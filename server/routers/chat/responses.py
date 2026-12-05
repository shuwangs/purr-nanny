"""Shared JSON error format for chat HTTP responses."""
from starlette.responses import JSONResponse


def error(code, message, status=400):
    return JSONResponse({'error': {'code': code, 'message': message}}, status_code=status)
