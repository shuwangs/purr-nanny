"""Local login sessions and authentication for the chat HTTP API."""
import hmac
import secrets
from contextvars import ContextVar

from starlette.requests import Request
from starlette.responses import JSONResponse

from server.identity import identity
from server.services.pet_photos import PHOTO_UPLOAD_LIMIT

from .responses import error


bearer_context = ContextVar('chat_mcp_bearer')
SESSION_COOKIE = 'cat_nanny_chat'


class ChatSessions:
    def __init__(self, password):
        self.password = password
        self.handles = set()

    async def login(self, request):
        try:
            data = await request.json()
            password = data['password']
            if not isinstance(password, str) or not hmac.compare_digest(
                password.encode(), self.password.encode()
            ):
                return error('unauthorized', 'Invalid chat password', 401)
        except (ValueError, KeyError, TypeError):
            return error('invalid_arguments', 'Supply a chat password')

        # Each app instance owns its bounded local login cache.
        if len(self.handles) >= 1000:
            return error('login_capacity', 'Restart the local chat server to clear unused logins', 503)
        handle = secrets.token_urlsafe(32)
        self.handles.add(handle)
        response = JSONResponse({'authenticated': True})
        response.set_cookie(
            SESSION_COOKIE, handle, httponly=True, samesite='strict',
            secure=request.url.scheme == 'https',
        )
        return response

    async def logout(self, request):
        self.handles.discard(request.cookies.get(SESSION_COOKIE))
        response = JSONResponse({'authenticated': False})
        response.delete_cookie(SESSION_COOKIE)
        return response

    def authenticated(self, request):
        return request.cookies.get(SESSION_COOKIE) in self.handles


class ChatAuth:
    def __init__(self, app, *, sessions, principal, mcp_token):
        self.app = app
        self.sessions = sessions
        self.principal = principal
        self.mcp_token = mcp_token

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http' or not scope['path'].startswith('/api/'):
            return await self.app(scope, receive, send)

        request = Request(scope, receive)
        origin = request.headers.get('origin')
        if origin and origin != f'{request.url.scheme}://{request.url.netloc}':
            return await error('invalid_origin', 'Cross-origin chat requests are disabled', 403)(scope, receive, send)
        length = request.headers.get('content-length', '0')
        path = scope['path']
        photo_upload = (
            scope['method'] == 'PUT' and path.endswith('/photo')
            and path.startswith('/api/chat/sessions/')
        )
        limit = PHOTO_UPLOAD_LIMIT if photo_upload else 32768
        if not length.isdigit() or int(length) > limit:
            return await error('request_too_large', 'Chat request is too large', 413)(scope, receive, send)
        if scope['path'] == '/api/chat/login':
            return await self.app(scope, receive, send)
        if not self.sessions.authenticated(request):
            return await error('unauthorized', 'Sign in with the chat password', 401)(scope, receive, send)

        identity_token = identity.set(self.principal)
        bearer_token = bearer_context.set(self.mcp_token)
        try:
            return await self.app(scope, receive, send)
        finally:
            identity.reset(identity_token)
            bearer_context.reset(bearer_token)
