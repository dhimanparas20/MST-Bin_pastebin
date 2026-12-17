import base64
import csv
import gzip
import hashlib
import hmac
import io
import json
import logging
import os
import random
import re
import secrets
import string
import time
from datetime import datetime, timedelta, timezone
from functools import wraps

from apscheduler.schedulers.background import BackgroundScheduler
from cryptography.fernet import Fernet
from dotenv import load_dotenv
from flask import Flask, Response, request, render_template, make_response, session, redirect, url_for, jsonify
from flask_restful import Api, Resource
from pymongo import MongoClient, ASCENDING, DESCENDING
from pymongo.errors import DuplicateKeyError, PyMongoError
from werkzeug.security import generate_password_hash, check_password_hash

load_dotenv()

logging.basicConfig(level=logging.INFO, format='%(asctime)s [%(levelname)s] %(message)s')
logger = logging.getLogger(__name__)

FLASK_ENV = os.getenv("FLASK_ENV", "dev")
# When true, templates use STATIC_BASE_URL (S3/CloudFront) and Flask does not serve public/.
# When false, Flask serves public/ and templates use relative paths (/css/...).
USE_CDN_STATIC = os.getenv("USE_CDN_STATIC", "false").lower() == "true"
STATIC_BASE_URL = os.getenv("STATIC_BASE_URL", "").rstrip("/")
MAX_PASTE_SIZE = int(os.getenv('MAX_PASTE_SIZE', '10000'))
ENCRYPTION_KEY = os.getenv('ENCRYPTION_KEY', '').strip()
ADMIN_USERNAME = os.getenv('ADMIN_USERNAME', 'admin')
ADMIN_PASSWORD = os.getenv('ADMIN_PASSWORD', 'admin')
ALLOWED_LANGUAGES = {
    'auto', 'plaintext', 'python', 'javascript', 'typescript', 'html', 'css',
    'json', 'bash', 'c', 'cpp', 'csharp', 'java', 'go', 'rust', 'sql',
    'yaml', 'xml', 'markdown', 'php', 'ruby', 'kotlin', 'swift', 'lua',
    'perl', 'dockerfile', 'nginx', 'ini', 'toml', 'env', 'log',
    'gitignore', 'makefile', 'caddyfile', 'terraform', 'groovy'
}
IP_REGEX = re.compile(r'^\d{1,3}(\.\d{1,3}){3}$|^[a-fA-F0-9:]+$')
# Prefixes exclude "_" so the separator in "<prefix>_<id>" is unambiguous.
PREFIX_REGEX = re.compile(r'^[a-zA-Z0-9-]{1,15}$')
CUSTOM_KEY_REGEX = re.compile(r'^[a-zA-Z0-9_-]{4,40}$')
# Longest stored key: 15-char prefix + "_" + 40-char custom key.
STORED_KEY_REGEX = re.compile(r'^[a-zA-Z0-9_-]{1,56}$')
PREFIX_SEARCH_LIMIT = 50
# Multi-file pastes: up to MAX_FILES files whose combined content fits MAX_PASTE_SIZE.
MAX_FILES = 10
FILE_NAME_MAX = 60
FILE_NAME_STRIP = re.compile(r'[^\w.\-+@() ]')

app: Flask = None

if USE_CDN_STATIC:
    if not STATIC_BASE_URL:
        logger.warning(
            "USE_CDN_STATIC=true but STATIC_BASE_URL is empty — "
            "static asset URLs will be broken"
        )
    logger.info(
        "CDN static mode | env=%s static_base_url=%s",
        FLASK_ENV, STATIC_BASE_URL or "(empty)",
    )
    app = Flask(__name__, static_folder=None)
else:
    logger.info(
        "Local static mode | env=%s (Flask serves public/)",
        FLASK_ENV,
    )
    app = Flask(__name__, static_folder="public", static_url_path="/")

_secret = os.getenv("SECRET_KEY", "")
if not _secret or _secret == "super_secret_key":
    if FLASK_ENV == "prod":
        raise RuntimeError("SECRET_KEY must be set to a strong random value in production")
    logger.warning("Using generated SECRET_KEY (not recommended for production)")
    _secret = secrets.token_hex(32)
app.secret_key = _secret

app.config['SESSION_COOKIE_HTTPONLY'] = True
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
if FLASK_ENV == "prod":
    app.config['SESSION_COOKIE_SECURE'] = True
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(hours=8)
app.config['MAX_CONTENT_LENGTH'] = MAX_PASTE_SIZE * 4

api = Api(app)
scheduler = BackgroundScheduler()


@app.context_processor
def inject_static_base_url():
    if USE_CDN_STATIC:
        return {"static_base_url": STATIC_BASE_URL}
    # Empty prefix → templates resolve to /css/..., /js/..., /img/...
    return {"static_base_url": ""}


@app.after_request
def after_request(response):
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'SAMEORIGIN'
    response.headers['X-XSS-Protection'] = '1; mode=block'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
    if FLASK_ENV == "prod":
        response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'

    accept_encoding = request.headers.get("Accept-Encoding", "")
    if "gzip" not in accept_encoding.lower():
        return response
    ct = response.content_type or ""
    if "text/html" not in ct and "application/json" not in ct:
        return response
    content = response.get_data()
    if len(content) < 500:
        return response
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", compresslevel=6) as gf:
        gf.write(content)
    response.set_data(buf.getvalue())
    response.headers["Content-Encoding"] = "gzip"
    response.headers["Content-Length"] = str(len(response.get_data()))
    response.headers["Vary"] = "Accept-Encoding"
    return response


@app.errorhandler(PyMongoError)
def handle_db_error(e):
    logger.error(f"Database error: {e}")
    return jsonify({"error": "Database unavailable"}), 503


@app.errorhandler(413)
def handle_too_large(e):
    return jsonify({"error": f"Request too large. Max paste size is {MAX_PASTE_SIZE} characters"}), 413


MONGO_CONNECTION_STRING = os.getenv("MONGO_CONNECTION_STRING", "mongodb://localhost:27017")
if not MONGO_CONNECTION_STRING:
    raise ValueError("MONGO_CONNECTION_STRING is not set in the environment variables")

client = MongoClient(
    MONGO_CONNECTION_STRING,
    maxPoolSize=10,
    minPoolSize=2,
    serverSelectionTimeoutMS=5000
)
db = client[os.getenv("MONGO_DB_NAME", "pastebin")]
pastes_collection = db[os.getenv("MONGO_COLLECTION_NAME", "pastes")]


def _ensure_indexes():
    try:
        pastes_collection.create_index("key", unique=True, background=True)
        pastes_collection.create_index([("created_at", DESCENDING)], background=True)
        pastes_collection.create_index([("open_count", DESCENDING)], background=True)
        pastes_collection.create_index([("created_at", ASCENDING), ("open_count", ASCENDING)], background=True)
        logger.info("MongoDB indexes ensured")
    except PyMongoError as e:
        logger.error(f"Failed to create indexes: {e}")


def _get_user_ip():
    xff = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    if xff and IP_REGEX.match(xff):
        return xff
    return request.remote_addr or "unknown"


def normalize_prefix(raw):
    """Trim, turn whitespace into "-" and drop a trailing "_" the user may have typed."""
    return re.sub(r'\s+', '-', (raw or '').strip()).rstrip('_')


def generate_key(prefix=''):
    key_length = int(os.getenv("KEY_LENGTH", "6"))
    chars = string.ascii_letters + string.digits
    head = f'{prefix}_' if prefix else ''
    max_retries = 10
    for _ in range(max_retries):
        key = head + "".join(random.choices(chars, k=key_length))
        try:
            pastes_collection.insert_one({'_id': key, 'key': key, '_temp': True})
            pastes_collection.delete_one({'_id': key, '_temp': True})
            return key
        except DuplicateKeyError:
            continue
    raise RuntimeError("Failed to generate a unique key after maximum retries")


def format_expiry(expires_at):
    if not expires_at:
        return None
    remaining = expires_at - int(time.time())
    if remaining <= 0:
        return None
    if remaining < 60:
        s = max(1, remaining)
        return f"Expires in {s} sec" if s == 1 else f"Expires in {s} secs"
    mins = remaining // 60
    if mins < 60:
        return f"Expires in {mins} min" if mins == 1 else f"Expires in {mins} mins"
    hours = mins // 60
    if hours < 24:
        return f"Expires in {hours} hour" if hours == 1 else f"Expires in {hours} hours"
    days = hours // 24
    if days < 7:
        return f"Expires in {days} day" if days == 1 else f"Expires in {days} days"
    weeks = days // 7
    if weeks < 5:
        return f"Expires in {weeks} week" if weeks == 1 else f"Expires in {weeks} weeks"
    months = days // 30
    return f"Expires in {months} month" if months == 1 else f"Expires in {months} months"


def _derive_fernet_key(secret):
    digest = hashlib.sha256(secret.encode()).digest()
    return base64.urlsafe_b64encode(digest)


# Built once at startup; read-only afterwards, so safe to share across threads.
# Password-derived instances are created per request and never cached, so user
# password material is not kept in memory.
SERVER_FERNET = Fernet(_derive_fernet_key(ENCRYPTION_KEY)) if ENCRYPTION_KEY else None


def _password_fernet(password):
    return Fernet(_derive_fernet_key(password))


def _encrypt(plaintext, fernet):
    return fernet.encrypt(plaintext.encode()).decode()


def _decrypt(ciphertext, fernet):
    if fernet is None:
        raise ValueError('Encryption key not configured')
    return fernet.decrypt(ciphertext.encode()).decode()


# Keys of pastes this browser just created. Lets the creator's post-save redirect
# skip the view counter without exposing a public bypass (the session is signed).
FRESH_PASTES_SESSION_KEY = 'fresh_pastes'
FRESH_PASTES_LIMIT = 5


def _remember_fresh_paste(key):
    fresh = [k for k in session.get(FRESH_PASTES_SESSION_KEY, []) if k != key]
    fresh.append(key)
    session[FRESH_PASTES_SESSION_KEY] = fresh[-FRESH_PASTES_LIMIT:]


def _consume_fresh_paste(key):
    fresh = session.get(FRESH_PASTES_SESSION_KEY, [])
    if key not in fresh:
        return False
    session[FRESH_PASTES_SESSION_KEY] = [k for k in fresh if k != key]
    return True


def _clean_file_name(raw, index, seen):
    name = FILE_NAME_STRIP.sub('', str(raw or '')).strip()[:FILE_NAME_MAX].strip() or f'file{index + 1}'
    base, dot, ext = name.rpartition('.')
    if not base:
        base, dot, ext = name, '', ''
    candidate, n = name, 2
    while candidate.lower() in seen:
        candidate = f'{base}-{n}{dot}{ext}'
        n += 1
    seen.add(candidate.lower())
    return candidate


def _parse_files(files_in):
    """Validate the "files" list of a multi-file save. Returns (files, error)."""
    if not isinstance(files_in, list) or not files_in:
        return None, 'files must be a non-empty list'
    if len(files_in) > MAX_FILES:
        return None, f'A paste can have at most {MAX_FILES} files'
    files, seen = [], set()
    for i, f in enumerate(files_in):
        if not isinstance(f, dict):
            return None, 'Each file must be an object'
        content = f.get('data', '')
        if not isinstance(content, str) or not content.strip():
            return None, f'File {i + 1} is empty'
        lang = str(f.get('language') or 'plaintext').strip()
        if lang not in ALLOWED_LANGUAGES or lang == 'auto':
            lang = 'plaintext'
        files.append({'name': _clean_file_name(f.get('name'), i, seen), 'language': lang, 'data': content})
    return files, None


def _paste_files(paste, plaintext):
    """Files of a multi-file paste from its decrypted data, or None for a single-file paste."""
    if not paste.get('multi_file'):
        return None
    try:
        raw = json.loads(plaintext)
    except (TypeError, ValueError):
        return None
    if not isinstance(raw, list):
        return None
    files = []
    for f in raw:
        if not isinstance(f, dict):
            continue
        lang = f.get('language', 'plaintext')
        files.append({
            'name': str(f.get('name', 'file')),
            'language': lang if lang in ALLOWED_LANGUAGES else 'plaintext',
            'data': str(f.get('data', '')),
        })
    return files or None


def _delete_expired_pastes():
    """Delete pastes past their expiry time, consumed view-once pastes and pastes at their view limit."""
    now = int(time.time())
    by_time = pastes_collection.delete_many({'expires_at': {'$exists': True, '$ne': None, '$lt': now}})
    view_once = pastes_collection.delete_many({'view_once': True, 'open_count': {'$gte': 1}})
    max_views = pastes_collection.delete_many({
        'max_views': {'$exists': True, '$ne': None},
        '$expr': {'$lte': ['$max_views', '$open_count']},
    })
    return {
        'expired': by_time.deleted_count,
        'view_once': view_once.deleted_count,
        'max_views': max_views.deleted_count,
    }


def _render_paste_page(**kwargs):
    defaults = {
        'paste': '',
        'paste_key': '',
        'paste_not_found': False,
        'heading': '',
        'description': '',
        'language': '',
        'open_count': 0,
        'password_required': False,
        'expires_text': None,
        'view_once': False,
        'max_views': None,
        'password_protected': False,
        'created_at': None,
        'encrypted_with': None,
        'files': None,
    }
    defaults.update(kwargs)
    return make_response(render_template('paste.html', **defaults))


class SavePaste(Resource):
    def post(self):
        json_data = request.get_json(silent=True) or {}
        data = json_data.get("data", "")
        heading = (json_data.get("heading", "My Paste") or "My Paste").strip()[:40] or "My Paste"
        description = (json_data.get("description", "") or "").strip()[:100]
        language = (json_data.get("language", "plaintext") or "plaintext").strip()
        if language not in ALLOWED_LANGUAGES:
            language = "plaintext"
        custom_key = (json_data.get("custom_key", "") or "").strip()
        prefix = normalize_prefix(json_data.get("prefix", ""))
        password = (json_data.get("password", "") or "").strip()
        expiry_value = json_data.get("expiry_value")
        expiry_unit = json_data.get("expiry_unit")
        view_once = json_data.get("view_once", False)
        max_views = json_data.get("max_views")
        user_ip = _get_user_ip()

        files = None
        if json_data.get('files') is not None:
            files, files_error = _parse_files(json_data.get('files'))
            if files_error:
                return {'error': files_error}, 400
            total = sum(len(f['data']) for f in files)
            if total > MAX_PASTE_SIZE:
                return {'error': f'Paste exceeds maximum size of {MAX_PASTE_SIZE} characters (all files combined)'}, 400
            language = files[0]['language']
            if len(files) == 1:
                data = files[0]['data']
                files = None
            else:
                data = json.dumps(files)
        elif not isinstance(data, str):
            return {"error": "No data provided"}, 400

        if not data:
            return {"error": "No data provided"}, 400

        if not files and len(data) > MAX_PASTE_SIZE:
            return {"error": f"Paste exceeds maximum size of {MAX_PASTE_SIZE} characters"}, 400

        if password:
            if " " in password:
                return {"error": "Password must not contain spaces"}, 400
            if len(password) > 128:
                return {"error": "Password must be 128 characters or fewer"}, 400

        if prefix and not PREFIX_REGEX.match(prefix):
            return {'error': 'Prefix must be 1-15 characters (a-z, A-Z, 0-9, -)'}, 400

        if custom_key:
            custom_key = re.sub(r'\s+', '-', custom_key)
            if not CUSTOM_KEY_REGEX.match(custom_key):
                return {'error': 'Custom key must be 4-40 characters (a-z, A-Z, 0-9, -, _)'}, 400
            key = f'{prefix}_{custom_key}' if prefix else custom_key
            if pastes_collection.find_one({'key': key}):
                return {'error': 'This custom key is already taken. Please choose another.'}, 409
        else:
            key = generate_key(prefix)

        encrypted_data = data
        if password:
            encrypted_data = _encrypt(data, _password_fernet(password))
        elif SERVER_FERNET:
            encrypted_data = _encrypt(data, SERVER_FERNET)

        paste = {
            'key': key,
            'data': encrypted_data,
            'heading': heading,
            'language': language,
            'created_at': int(time.time()),
            'ip_address': user_ip,
            'open_count': 0,
        }
        if description:
            paste['description'] = description
        if files:
            paste['multi_file'] = True
            paste['file_count'] = len(files)
        if password:
            paste['password_hash'] = generate_password_hash(password)
            paste['encrypted_with'] = 'password'
        elif ENCRYPTION_KEY:
            paste['encrypted_with'] = 'server'

        if view_once:
            paste["view_once"] = True

        if max_views:
            try:
                mv = int(max_views)
                if mv < 1:
                    return {"error": "Max views must be at least 1"}, 400
                if mv > 1000:
                    return {"error": "Max views cannot exceed 1000"}, 400
                paste["max_views"] = mv
            except (ValueError, TypeError):
                return {"error": "Invalid max views value"}, 400

        if expiry_value and expiry_unit:
            try:
                val = int(expiry_value)
                if val < 1:
                    return {"error": "Expiry value must be at least 1"}, 400
                unit_map = {
                    "seconds": 1,
                    "minutes": 60,
                    "hours": 3600,
                    "days": 86400,
                    "weeks": 604800,
                    "months": 2592000,
                }
                if expiry_unit not in unit_map:
                    return {"error": "Invalid expiry unit"}, 400
                max_vals = {"seconds": 86400, "minutes": 1440, "hours": 720, "days": 365, "weeks": 52, "months": 12}
                if val > max_vals.get(expiry_unit, 9999):
                    return {"error": f"Max expiry is {max_vals[expiry_unit]} {expiry_unit}"}, 400
                paste["expires_at"] = int(time.time()) + val * unit_map[expiry_unit]
            except (ValueError, TypeError):
                return {"error": "Invalid expiry value"}, 400

        try:
            pastes_collection.insert_one(paste)
        except DuplicateKeyError:
            return {"error": "Key collision occurred, please try again"}, 409
        if view_once or 'max_views' in paste:
            _remember_fresh_paste(key)
        return {"url": f"{request.host_url}{key}"}, 201


class GetPaste(Resource):
    def get(self, key):
        if key in ('admin', 'api', 'health'):
            return _render_paste_page(paste_key=key, paste_not_found=True)

        paste = pastes_collection.find_one({"key": key})

        if not paste:
            return _render_paste_page(paste_key=key, paste_not_found=True)

        now = int(time.time())
        if "expires_at" in paste and paste["expires_at"] and paste["expires_at"] < now:
            pastes_collection.delete_one({"key": key})
            return _render_paste_page(paste_key=key, paste_not_found=True)

        if paste.get("view_once") and paste.get("open_count", 0) > 0:
            pastes_collection.delete_one({"key": key})
            return _render_paste_page(paste_key=key, paste_not_found=True)

        if "max_views" in paste and paste.get("open_count", 0) >= paste["max_views"]:
            pastes_collection.delete_one({"key": key})
            return _render_paste_page(paste_key=key, paste_not_found=True)

        heading = paste.get("heading", "My Paste")
        description = paste.get("description", "")
        language = paste.get("language", "plaintext")
        expires_text = format_expiry(paste.get("expires_at"))
        is_view_once = paste.get("view_once", False)
        max_views = paste.get("max_views")
        created_at = paste.get("created_at")
        encrypted_with = paste.get("encrypted_with")
        password_protected = "password_hash" in paste
        meta = dict(
            heading=heading,
            description=description,
            language=language,
            paste_key=paste["key"],
            expires_text=expires_text,
            view_once=is_view_once,
            max_views=max_views,
            created_at=created_at,
            encrypted_with=encrypted_with,
            password_protected=password_protected,
            open_count=paste.get("open_count", 0),
            paste_not_found=False,
        )

        if password_protected:
            return _render_paste_page(paste="", password_required=True, **meta)

        if not _consume_fresh_paste(key):
            pastes_collection.update_one({'key': key}, {'$inc': {'open_count': 1}})

        paste_data = paste['data']
        if encrypted_with == 'server':
            try:
                paste_data = _decrypt(paste_data, SERVER_FERNET)
            except Exception:
                paste_data = '[Decryption failed]'

        files = _paste_files(paste, paste_data)
        if files:
            paste_data = files[0]['data']
            meta['language'] = files[0]['language']
        return _render_paste_page(paste=paste_data, password_required=False, files=files, **meta)


def _access_payload(paste, paste_data):
    files = _paste_files(paste, paste_data)
    return {
        "ok": True,
        "paste": files[0]['data'] if files else paste_data,
        "files": files,
        "heading": paste.get("heading", "My Paste"),
        "description": paste.get("description", ""),
        "language": files[0]['language'] if files else paste.get("language", "plaintext"),
    }


class AccessPaste(Resource):
    def post(self, key):
        paste = pastes_collection.find_one({"key": key})
        if not paste:
            return {"error": "Paste not found"}, 404

        now = int(time.time())
        if "expires_at" in paste and paste["expires_at"] and paste["expires_at"] < now:
            pastes_collection.delete_one({"key": key})
            return {"error": "Paste not found"}, 404

        if paste.get("view_once") and paste.get("open_count", 0) > 0:
            pastes_collection.delete_one({"key": key})
            return {"error": "Paste not found"}, 404

        if "max_views" in paste and paste.get("open_count", 0) >= paste["max_views"]:
            pastes_collection.delete_one({"key": key})
            return {"error": "Paste not found"}, 404

        if "password_hash" not in paste:
            pastes_collection.update_one({"key": key}, {"$inc": {"open_count": 1}})
            paste_data = paste["data"]
            if paste.get('encrypted_with') == 'server':
                try:
                    paste_data = _decrypt(paste_data, SERVER_FERNET)
                except Exception:
                    paste_data = '[Decryption failed]'
            return _access_payload(paste, paste_data)

        json_data = request.get_json(silent=True) or {}
        password = (json_data.get("password", "") or "").strip()
        if not check_password_hash(paste["password_hash"], password):
            return {"error": "Incorrect password"}, 403

        pastes_collection.update_one({"key": key}, {"$inc": {"open_count": 1}})
        paste_data = paste["data"]
        if paste.get('encrypted_with') == 'password':
            try:
                paste_data = _decrypt(paste_data, _password_fernet(password))
            except Exception:
                paste_data = '[Decryption failed]'
        return _access_payload(paste, paste_data)


class Index(Resource):
    def get(self):
        return make_response(render_template("index.html"))


@app.route('/health')
def health():
    try:
        client.admin.command('ping')
        return jsonify({
            "status": "healthy",
            "environment": FLASK_ENV,
            "use_cdn_static": USE_CDN_STATIC,
        }), 200
    except Exception:
        return jsonify({"status": "unhealthy"}), 503


@app.route('/api/search')
def api_search_prefix():
    """Public prefix search: metadata of live pastes whose key starts with "<prefix>_".

    Never returns paste content or the creator's IP, and does not count a view.
    """
    prefix = normalize_prefix(request.args.get('prefix', ''))
    if not PREFIX_REGEX.match(prefix):
        return jsonify({'error': 'Prefix must be 1-15 characters (a-z, A-Z, 0-9, -)'}), 400

    now = int(time.time())
    query = {
        'key': {'$regex': f'^{re.escape(prefix)}_', '$options': 'i'},
        # Leave out pastes that the next view would delete anyway.
        '$nor': [
            {'expires_at': {'$lt': now}},
            {'view_once': True, 'open_count': {'$gte': 1}},
            {'max_views': {'$type': 'number'}, '$expr': {'$lte': ['$max_views', '$open_count']}},
        ],
    }
    projection = {'data': 0, 'ip_address': 0, 'password_hash': 0, '_id': 0}
    total = pastes_collection.count_documents(query)
    docs = pastes_collection.find(query, projection).sort('created_at', DESCENDING).limit(PREFIX_SEARCH_LIMIT)

    results = []
    for p in docs:
        results.append({
            'key': p.get('key', ''),
            'heading': p.get('heading', 'My Paste'),
            'description': p.get('description', ''),
            'language': p.get('language', 'plaintext'),
            'created_at': p.get('created_at'),
            'expires_at': p.get('expires_at'),
            'expires_text': format_expiry(p.get('expires_at')),
            'open_count': p.get('open_count', 0),
            'max_views': p.get('max_views'),
            'view_once': bool(p.get('view_once')),
            'password_protected': p.get('encrypted_with') == 'password',
            'encrypted_with': p.get('encrypted_with'),
            'file_count': p.get('file_count'),
        })

    return jsonify({
        'prefix': prefix,
        'results': results,
        'total': total,
        'limit': PREFIX_SEARCH_LIMIT,
    })


def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not session.get('admin_logged_in'):
            if request.path.startswith('/api/'):
                return jsonify({"error": "Unauthorized"}), 401
            return redirect(url_for('admin_login'))
        return f(*args, **kwargs)
    return decorated_function


@app.route('/admin/login', methods=['GET', 'POST'])
def admin_login():
    if session.get('admin_logged_in'):
        return redirect(url_for('admin_dashboard'))

    error = None
    if request.method == 'POST':
        username = (request.form.get('username', '') or '').strip()
        password = (request.form.get('password', '') or '').strip()
        if hmac.compare_digest(username, ADMIN_USERNAME) and hmac.compare_digest(password, ADMIN_PASSWORD):
            session.clear()
            session['admin_logged_in'] = True
            session['admin_username'] = username
            session.permanent = True
            logger.info(f"Admin login successful from {_get_user_ip()}")
            return redirect(url_for('admin_dashboard'))
        else:
            logger.warning(f"Failed admin login attempt from {_get_user_ip()}")
            error = 'Invalid credentials'

    return make_response(render_template('admin_login.html', error=error))


@app.route('/admin/logout', methods=['POST'])
def admin_logout():
    logger.info(f"Admin logout from {_get_user_ip()}")
    session.clear()
    return redirect(url_for('admin_login'))


@app.route('/admin')
@admin_required
def admin_dashboard():
    return make_response(render_template('admin.html', username=session.get('admin_username', 'admin')))


def _admin_query_from_args():
    """Mongo query plus (sort field, direction) from the admin list/export query string."""
    search = (request.args.get('search', '') or '').strip()
    sort_by = request.args.get('sort_by', 'created_at')
    sort_order = request.args.get('sort_order', 'desc')
    language_filter = (request.args.get('language', '') or '').strip()
    encrypted_filter = (request.args.get('encrypted', '') or '').strip()

    query = {'_temp': {'$exists': False}}

    if search:
        safe_search = re.escape(search)
        query['$or'] = [
            {'key': {'$regex': safe_search, '$options': 'i'}},
            {'heading': {'$regex': safe_search, '$options': 'i'}},
            {'ip_address': {'$regex': safe_search, '$options': 'i'}}
        ]

    if language_filter and language_filter in ALLOWED_LANGUAGES:
        query['language'] = language_filter

    if encrypted_filter == 'server':
        query['encrypted_with'] = 'server'
    elif encrypted_filter == 'password':
        query['encrypted_with'] = 'password'
    elif encrypted_filter == 'none':
        query['encrypted_with'] = {'$exists': False}

    valid_sort_fields = {'created_at', 'open_count', 'key', 'heading', 'language'}
    if sort_by not in valid_sort_fields:
        sort_by = 'created_at'
    sort_direction = -1 if sort_order == 'desc' else 1
    return query, sort_by, sort_direction


@app.route('/api/admin/pastes')
@admin_required
def api_admin_pastes():
    page = max(1, request.args.get('page', 1, type=int))
    per_page = max(1, min(request.args.get('per_page', 20, type=int), 100))
    query, sort_by, sort_direction = _admin_query_from_args()
    total = pastes_collection.count_documents(query)

    skips = (page - 1) * per_page
    pastes = list(pastes_collection.find(query).sort(sort_by, sort_direction).skip(skips).limit(per_page))

    paste_list = []
    for i, paste in enumerate(pastes):
        paste_list.append({
            'index': skips + i + 1,
            'key': paste.get('key', ''),
            'heading': paste.get('heading', 'My Paste'),
            'language': paste.get('language', 'plaintext'),
            'created_at': paste.get('created_at', 0),
            'ip_address': paste.get('ip_address', ''),
            'open_count': paste.get('open_count', 0),
            'encrypted_with': paste.get('encrypted_with', None),
            'password_hash': 'password_hash' in paste,
            'expires_at': paste.get('expires_at', None),
            'view_once': paste.get('view_once', False),
            'max_views': paste.get('max_views', None),
            'file_count': paste.get('file_count'),
            'data_length': len(paste.get('data', ''))
        })

    total_pages = max(1, (total + per_page - 1) // per_page)

    return jsonify({
        'pastes': paste_list,
        'total': total,
        'page': page,
        'per_page': per_page,
        'total_pages': total_pages
    })


@app.route('/api/admin/paste/<string:key>')
@admin_required
def api_admin_paste_detail(key):
    paste = pastes_collection.find_one({"key": key})
    if not paste:
        return jsonify({'error': 'Paste not found'}), 404

    paste_data = paste.get('data', '')
    encrypted_with = paste.get('encrypted_with')

    if encrypted_with == 'server':
        try:
            paste_data = _decrypt(paste_data, SERVER_FERNET)
        except Exception:
            paste_data = '[Decryption failed]'
    elif encrypted_with == 'password':
        paste_data = '[Password protected]'

    files = _paste_files(paste, paste_data) if encrypted_with != 'password' else None

    return jsonify({
        'files': files,
        'file_count': paste.get('file_count'),
        'key': paste.get('key', ''),
        'heading': paste.get('heading', 'My Paste'),
        'description': paste.get('description', ''),
        'language': paste.get('language', 'plaintext'),
        'created_at': paste.get('created_at', 0),
        'ip_address': paste.get('ip_address', ''),
        'open_count': paste.get('open_count', 0),
        'encrypted_with': encrypted_with,
        'password_hash': 'password_hash' in paste,
        'expires_at': paste.get('expires_at', None),
        'view_once': paste.get('view_once', False),
        'max_views': paste.get('max_views', None),
        'data': paste_data,
        'data_length': len(paste.get('data', ''))
    })


@app.route('/api/admin/paste/<string:key>', methods=['DELETE'])
@admin_required
def api_admin_delete_paste(key):
    result = pastes_collection.delete_one({"key": key})
    if result.deleted_count == 0:
        return jsonify({'error': 'Paste not found'}), 404
    logger.info(f"Admin deleted paste {key}")
    return jsonify({'ok': True, 'message': f'Paste {key} deleted'})


@app.route('/api/admin/pastes', methods=['DELETE'])
@admin_required
def api_admin_batch_delete_pastes():
    json_data = request.get_json(silent=True) or {}
    keys = json_data.get('keys', [])
    if not isinstance(keys, list) or not keys:
        return jsonify({'error': 'Provide a non-empty list of keys'}), 400
    if len(keys) > 100:
        return jsonify({'error': 'Cannot delete more than 100 pastes at once'}), 400

    cleaned = []
    seen = set()
    for raw in keys:
        if not isinstance(raw, str):
            return jsonify({'error': 'All keys must be strings'}), 400
        key = raw.strip()
        if not key or key in seen:
            continue
        if not STORED_KEY_REGEX.match(key):
            return jsonify({'error': f'Invalid key: {key[:50]}'}), 400
        seen.add(key)
        cleaned.append(key)

    if not cleaned:
        return jsonify({'error': 'No valid keys provided'}), 400

    result = pastes_collection.delete_many({'key': {'$in': cleaned}})
    logger.info(f"Admin batch-deleted {result.deleted_count} pastes ({len(cleaned)} requested)")
    return jsonify({
        'ok': True,
        'deleted': result.deleted_count,
        'requested': len(cleaned),
        'message': f'Deleted {result.deleted_count} of {len(cleaned)} selected pastes',
    })


@app.route('/api/admin/delete-expired', methods=['DELETE'])
@admin_required
def api_admin_delete_expired():
    counts = _delete_expired_pastes()
    total_deleted = sum(counts.values())
    logger.info(f"Admin deleted {total_deleted} expired pastes {counts}")
    return jsonify({'ok': True, 'deleted': total_deleted, 'message': f'Deleted {total_deleted} expired pastes'})


@app.route('/api/admin/analytics')
@admin_required
def api_admin_analytics():
    total_pastes = pastes_collection.count_documents({})

    pipeline = [
        {'$group': {'_id': '$language', 'count': {'$sum': 1}}},
        {'$sort': {'count': -1}},
        {'$limit': 10}
    ]
    language_stats = list(pastes_collection.aggregate(pipeline))

    pipeline = [
        {'$group': {'_id': '$encrypted_with', 'count': {'$sum': 1}}}
    ]
    encryption_stats = list(pastes_collection.aggregate(pipeline))

    pipeline = [
        {'$group': {'_id': None, 'total_views': {'$sum': '$open_count'}}}
    ]
    total_views_result = list(pastes_collection.aggregate(pipeline))
    total_views = total_views_result[0]['total_views'] if total_views_result else 0

    pipeline = [
        {'$group': {'_id': None, 'avg_views': {'$avg': '$open_count'}}}
    ]
    avg_views_result = list(pastes_collection.aggregate(pipeline))
    avg_views = round(avg_views_result[0]['avg_views'], 2) if avg_views_result else 0

    now = int(time.time())
    pastes_last_day = pastes_collection.count_documents({'created_at': {'$gte': now - 86400}})
    pastes_last_week = pastes_collection.count_documents({'created_at': {'$gte': now - 604800}})
    pastes_last_month = pastes_collection.count_documents({'created_at': {'$gte': now - 2592000}})

    password_protected = pastes_collection.count_documents({'password_hash': {'$exists': True}})
    view_once_pastes = pastes_collection.count_documents({'view_once': True})
    encrypted_pastes = pastes_collection.count_documents({'encrypted_with': {'$exists': True}})

    return jsonify({
        'total_pastes': total_pastes,
        'total_views': total_views,
        'avg_views': avg_views,
        'pastes_last_day': pastes_last_day,
        'pastes_last_week': pastes_last_week,
        'pastes_last_month': pastes_last_month,
        'password_protected': password_protected,
        'view_once_pastes': view_once_pastes,
        'encrypted_pastes': encrypted_pastes,
        'language_stats': [{'language': s['_id'] or 'unknown', 'count': s['count']} for s in language_stats],
        'encryption_stats': encryption_stats,
    })


def _csv_cell(value):
    """Stringify for CSV and neutralise spreadsheet formula injection."""
    if value is None:
        return ''
    text = str(value)
    if text and text[0] in ('=', '+', '-', '@', '\t', '\r'):
        return "'" + text
    return text


def _iso(epoch):
    if not epoch:
        return ''
    try:
        return datetime.fromtimestamp(int(epoch), timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')
    except (TypeError, ValueError, OverflowError, OSError):
        return ''


def _export_content(paste):
    encrypted_with = paste.get('encrypted_with')
    if encrypted_with == 'password':
        return '[Password protected]'
    data = paste.get('data', '')
    if encrypted_with == 'server':
        try:
            data = _decrypt(data, SERVER_FERNET)
        except Exception:
            return '[Decryption failed]'
    files = _paste_files(paste, data)
    if files:
        return '\n\n'.join(f"===== {f['name']} ({f['language']}) =====\n{f['data']}" for f in files)
    return data


EXPORT_COLUMNS = [
    'key', 'url', 'title', 'description', 'language', 'files', 'created_at', 'ip_address',
    'views', 'max_views', 'view_once', 'password_protected', 'encrypted_with', 'expires_at', 'stored_size',
]


@app.route('/api/admin/export.csv')
@admin_required
def api_admin_export_csv():
    query, sort_by, sort_direction = _admin_query_from_args()
    include_content = request.args.get('content') == '1'
    host = request.host_url
    columns = EXPORT_COLUMNS + (['content'] if include_content else [])

    def generate():
        buf = io.StringIO()
        writer = csv.writer(buf)
        buf.write('\ufeff')
        writer.writerow(columns)
        yield buf.getvalue()
        for paste in pastes_collection.find(query).sort(sort_by, sort_direction):
            buf.seek(0)
            buf.truncate(0)
            row = [
                paste.get('key', ''),
                f"{host}{paste.get('key', '')}",
                paste.get('heading', ''),
                paste.get('description', ''),
                paste.get('language', 'plaintext'),
                paste.get('file_count') or 1,
                _iso(paste.get('created_at')),
                paste.get('ip_address', ''),
                paste.get('open_count', 0),
                paste.get('max_views') or '',
                'yes' if paste.get('view_once') else 'no',
                'yes' if 'password_hash' in paste else 'no',
                paste.get('encrypted_with') or 'none',
                _iso(paste.get('expires_at')),
                len(paste.get('data', '')),
            ]
            if include_content:
                row.append(_export_content(paste))
            writer.writerow([_csv_cell(v) for v in row])
            yield buf.getvalue()

    filename = f"mstbin-pastes-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}.csv"
    logger.info(f"Admin exported pastes CSV (content={include_content}) from {_get_user_ip()}")
    return Response(generate(), mimetype='text/csv', headers={
        'Content-Disposition': f'attachment; filename="{filename}"',
        'Cache-Control': 'no-store',
    })


@app.route('/api/admin/timeline')
@admin_required
def api_admin_timeline():
    """Pastes created per day for the last N days, bucketed in the browser's time zone."""
    days = max(7, min(request.args.get('days', 30, type=int), 365))
    # Minutes behind UTC, as JavaScript's Date#getTimezoneOffset() reports (IST = -330).
    tz = max(-840, min(request.args.get('tz', 0, type=int), 840))
    offset = tz * 60
    today = (int(time.time()) - offset) // 86400
    start_day = today - days + 1
    start_ts = start_day * 86400 + offset
    pipeline = [
        {'$match': {'created_at': {'$gte': start_ts}, '_temp': {'$exists': False}}},
        {'$group': {
            '_id': {'$floor': {'$divide': [{'$subtract': ['$created_at', offset]}, 86400]}},
            'count': {'$sum': 1},
            'views': {'$sum': '$open_count'},
        }},
    ]
    buckets = {int(b['_id']): b for b in pastes_collection.aggregate(pipeline)}
    timeline = []
    for day in range(start_day, today + 1):
        bucket = buckets.get(day, {})
        timeline.append({
            'date': datetime.fromtimestamp(day * 86400, timezone.utc).strftime('%Y-%m-%d'),
            'count': bucket.get('count', 0),
            'views': bucket.get('views', 0),
        })
    return jsonify({'days': days, 'timeline': timeline, 'total': sum(t['count'] for t in timeline)})


api.add_resource(SavePaste, "/api/save")
api.add_resource(AccessPaste, "/api/access/<string:key>")
api.add_resource(GetPaste, "/<string:key>")
api.add_resource(Index, "/")


CLEANUP_INTERVAL_SECONDS = 7 * 24 * 3600
# Each Gunicorn worker runs its own scheduler. Workers claim the run through this
# document so only the first one in a cycle does the cleanup.
scheduler_locks = db['scheduler_locks']


def _claim_scheduled_run(job_id, interval_seconds):
    now = int(time.time())
    # Allow an hour of slack so normal timer drift never skips a cycle.
    next_run = now + interval_seconds - 3600
    try:
        # Matches when the cycle is due; inserts on the very first run. When the
        # document exists but is not due, the upsert collides on _id instead.
        scheduler_locks.update_one(
            {'_id': job_id, 'next_run': {'$lte': now}},
            {'$set': {'next_run': next_run, 'last_run': now}},
            upsert=True,
        )
    except DuplicateKeyError:
        return False
    return True


def delete_pastes():
    if not _claim_scheduled_run('delete_pastes', CLEANUP_INTERVAL_SECONDS):
        logger.info("Scheduled cleanup already handled by another worker")
        return

    logger.info(f"Running scheduled cleanup at {datetime.now()}")
    threshold = int(time.time()) - CLEANUP_INTERVAL_SECONDS
    result = pastes_collection.delete_many({"open_count": {"$lt": 2}, "created_at": {"$lt": threshold}})
    logger.info(f"Deleted {result.deleted_count} old low-view pastes")

    counts = _delete_expired_pastes()
    logger.info(f"Deleted expired pastes {counts}")


scheduler.add_job(delete_pastes, "interval", seconds=CLEANUP_INTERVAL_SECONDS)

if FLASK_ENV != "prod":
    _ensure_indexes()
else:
    try:
        _ensure_indexes()
    except Exception as e:
        logger.error(f"Index creation failed: {e}")

if __name__ == "__main__":
    scheduler.start()
    app.run(
        debug=os.getenv("FLASK_DEBUG", "False").lower() == "true" and FLASK_ENV != "prod",
        port=int(os.getenv("FLASK_PORT", "5000")),
        threaded=True,
        host=os.getenv("FLASK_HOST", "0.0.0.0"),
    )
else:
    scheduler.start()
