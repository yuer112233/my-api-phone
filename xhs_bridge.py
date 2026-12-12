#!/usr/bin/env python3
"""凛凛机小红书 Lite 的只读桥接。

接口层为独立实现，内容访问调用 MIT 项目 cv-cat/Spider_XHS：
  git clone https://github.com/cv-cat/Spider_XHS.git
  python -m pip install -r Spider_XHS/requirements.txt  # Python 3.10+
  python xhs_bridge.py --spider-path /path/to/Spider_XHS --host 127.0.0.1 --port 8787

桥接不保存 Cookie。公网部署请同时设置 XHS_BRIDGE_TOKEN，并只在 HTTPS 后运行。
"""
from __future__ import annotations

import argparse
import hmac
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode, urlparse

XHSPcAuth = None
XHS_Apis = None
BRIDGE_TOKEN = os.environ.get('XHS_BRIDGE_TOKEN', '')
ALLOWED_ORIGINS = {x.strip() for x in os.environ.get('XHS_ALLOWED_ORIGINS', '*').split(',') if x.strip()}


def load_spider(path: str) -> None:
    global XHSPcAuth, XHS_Apis
    root = str(Path(path).expanduser().resolve())
    if root not in sys.path:
        sys.path.insert(0, root)
    try:
        from xhs_utils.xhs_pc.auth import XHSPcAuth as Auth
        from apis.xhs_pc_apis import XHS_Apis as Apis
    except ImportError as exc:
        raise SystemExit(f'无法加载 Spider_XHS：{exc}\n请检查 --spider-path，并安装上游 requirements.txt。')
    XHSPcAuth, XHS_Apis = Auth, Apis


def clamp_num(value, default=10, maximum=20) -> int:
    try:
        return max(1, min(maximum, int(value)))
    except (TypeError, ValueError):
        return default


def first(mapping: dict, *keys, default=''):
    for key in keys:
        value = mapping.get(key)
        if value not in (None, ''):
            return value
    return default


def cover_of(card: dict) -> str:
    images = first(card, 'image_list', 'imageList', default=[]) or []
    if images:
        image = images[0]
        url = first(image, 'url_default', 'urlDefault', 'url')
        if not url:
            for info in image.get('info_list', image.get('infoList', [])) or []:
                url = info.get('url', '')
                if url:
                    break
        if isinstance(url, str) and url.startswith(('https://', 'http://')):
            return url
    cover = card.get('cover') or {}
    url = first(cover, 'url_default', 'urlDefault', 'url') if isinstance(cover, dict) else ''
    return url if isinstance(url, str) and url.startswith(('https://', 'http://')) else ''


def normalize_note(item: dict, source='pc_feed') -> dict | None:
    if not isinstance(item, dict):
        return None
    card = first(item, 'note_card', 'noteCard', 'note', default={}) or {}
    if not isinstance(card, dict):
        card = {}
    note_id = str(first(item, 'id', 'note_id', 'noteId') or first(card, 'note_id', 'noteId', 'id'))
    if not note_id:
        return None
    user = first(card, 'user', 'user_info', 'userInfo', default={}) or {}
    interact = first(card, 'interact_info', 'interactInfo', default={}) or {}
    token = str(first(item, 'xsec_token', 'xsecToken') or first(card, 'xsec_token', 'xsecToken'))
    query = {'xsec_source': source}
    if token:
        query['xsec_token'] = token
    return {
        'id': note_id,
        'title': str(first(card, 'title', 'display_title', 'displayTitle'))[:160],
        'desc': str(first(card, 'desc', 'content'))[:12000],
        'author': str(first(user, 'nickname', 'nick_name', 'nickName', default='小红书用户'))[:100],
        'likes': str(first(interact, 'liked_count', 'likedCount', 'likes', default='0')),
        'cover': cover_of(card),
        'url': 'https://www.xiaohongshu.com/explore/' + note_id + '?' + urlencode(query),
    }


def extract_notes(payload) -> list[dict]:
    if isinstance(payload, list):
        items = payload
    elif isinstance(payload, dict):
        data = payload.get('data', payload)
        items = first(data, 'items', 'notes', 'note_list', 'noteList', default=[]) if isinstance(data, dict) else []
        if not items and isinstance(data, dict) and first(data, 'note_card', 'noteCard', 'note'):
            items = [data]
    else:
        items = []
    result, seen = [], set()
    for item in items or []:
        note = normalize_note(item)
        if note and note['id'] not in seen:
            seen.add(note['id'])
            result.append(note)
    return result


class Handler(BaseHTTPRequestHandler):
    server_version = 'KinXhsLite/1.0'
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *args):
        sys.stderr.write('[xhs-lite] ' + (fmt % args) + '\n')

    def cors_origin(self):
        origin = self.headers.get('Origin', '')
        if '*' in ALLOWED_ORIGINS:
            return '*'
        return origin if origin in ALLOWED_ORIGINS else ''

    def send_json(self, status, value):
        body = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        self.send_response(status)
        origin = self.cors_origin()
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
            if origin != '*':
                self.send_header('Vary', 'Origin')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Xhs-Cookie, X-Bridge-Token')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_json(200, {'ok': True})

    def do_GET(self):
        if self.path.rstrip('/') == '/api/health':
            self.send_json(200, {'ok': True, 'mode': 'readonly', 'upstream': 'cv-cat/Spider_XHS'})
        else:
            self.send_json(404, {'ok': False, 'error': '未知接口'})

    def do_POST(self):
        cookie = self.headers.get('X-Xhs-Cookie', '').strip()
        try:
            if BRIDGE_TOKEN and not hmac.compare_digest(self.headers.get('X-Bridge-Token', ''), BRIDGE_TOKEN):
                return self.send_json(401, {'ok': False, 'error': '桥接访问令牌不正确'})
            action = self.path.rstrip('/').rsplit('/', 1)[-1]
            if action not in ('homefeed', 'search', 'detail'):
                return self.send_json(404, {'ok': False, 'error': '未知接口'})
            if not cookie or 'a1=' not in cookie or 'web_session=' not in cookie:
                return self.send_json(400, {'ok': False, 'error': '需要包含 a1 和 web_session 的完整登录 Cookie'})
            length = int(self.headers.get('Content-Length', '0') or 0)
            if length > 32768:
                return self.send_json(413, {'ok': False, 'error': '请求过大'})
            body = json.loads(self.rfile.read(length) or b'{}')
            if not isinstance(body, dict):
                raise ValueError('请求体必须是 JSON 对象')
            api = XHS_Apis(XHSPcAuth.from_cookie(cookie))
            if action == 'homefeed':
                success, msg, payload = api.get_homefeed_recommend_by_num('homefeed_recommend', clamp_num(body.get('num')))
                notes = extract_notes(payload)
            elif action == 'search':
                query = str(body.get('query', '')).strip()[:80]
                if not query:
                    return self.send_json(400, {'ok': False, 'error': '搜索词不能为空'})
                success, msg, payload = api.search_some_note(query, clamp_num(body.get('num')))
                notes = [n for item in (payload or []) if (n := normalize_note(item, 'pc_search'))]
            else:
                url = str(body.get('url', '')).strip()
                host = (urlparse(url).hostname or '').lower()
                if host != 'xiaohongshu.com' and not host.endswith('.xiaohongshu.com'):
                    return self.send_json(400, {'ok': False, 'error': '详情地址必须来自小红书'})
                success, msg, payload = api.get_note_info(url)
                notes = extract_notes(payload)
            if not success:
                return self.send_json(502, {'ok': False, 'error': str(msg or '小红书接口返回失败')[:400]})
            if not notes:
                return self.send_json(502, {'ok': False, 'error': '接口成功了，但没有识别到笔记；上游页面结构可能已变化'})
            self.send_json(200, {'ok': True, 'notes': notes})
        except Exception as exc:
            message = str(exc)[:500]
            if cookie:
                message = message.replace(cookie, '[Cookie 已隐藏]')
            self.send_json(500, {'ok': False, 'error': message or exc.__class__.__name__})


def main():
    parser = argparse.ArgumentParser(description='凛凛机小红书 Lite 只读桥接（Spider_XHS）')
    parser.add_argument('--spider-path', default=os.environ.get('SPIDER_XHS_PATH', 'Spider_XHS'))
    parser.add_argument('--host', default=os.environ.get('XHS_BRIDGE_HOST', '127.0.0.1'))
    parser.add_argument('--port', type=int, default=int(os.environ.get('XHS_BRIDGE_PORT', '8787')))
    args = parser.parse_args()
    load_spider(args.spider_path)
    print(f'只读桥接已启动：http://{args.host}:{args.port}/api （Cookie 不会落盘）')
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()


if __name__ == '__main__':
    main()
