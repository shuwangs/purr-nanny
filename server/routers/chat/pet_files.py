"""Authenticated observation photo and veterinary report routes."""

import smtplib

import anyio
from pydantic import ValidationError
from starlette.responses import JSONResponse, Response

from server.adapters.report_email import mailbox
from server.identity import identity
from server.schemas.care_tools import WindowQuery
from server.schemas.chat import EmailReport
from server.services.pet_photos import PHOTO_UPLOAD_LIMIT, normalize_photo
from server.services.vet_reports import report_html

from .auth import bearer_context
from .responses import error

PRIVATE_HEADERS = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}


class PetFilesRoutes:
    def __init__(self, gateway, photos, email):
        self.gateway = gateway
        self.photos = photos
        self.email = email

    async def observation_photo(self, request):
        if self.photos is None:
            return error("photo_unavailable", "Photo storage is unavailable.", 503)
        household = identity.get().household_id
        event_id = request.path_params["event_id"]
        found = await anyio.to_thread.run_sync(
            self.photos.has_observation, household, request.path_params["conversation"], event_id
        )
        if not found:
            return error("not_found", "Observation not found in this conversation.", 404)
        if request.method == "PUT":
            image = await self._read_photo(request)
            if isinstance(image, Response):
                return image
            await anyio.to_thread.run_sync(self.photos.put_observation, household, event_id, image)
            return JSONResponse({"saved": True})
        return await self.record_photo(request)

    async def record_photo(self, request):
        if self.photos is None:
            return error("not_found", "No photo has been saved for this observation.", 404)
        household = identity.get().household_id
        event_id = request.path_params["event_id"]
        image = await anyio.to_thread.run_sync(self.photos.get_observation, household, event_id)
        if image is None:
            return error("not_found", "No photo has been saved for this observation.", 404)
        return Response(image, media_type="image/jpeg", headers=PRIVATE_HEADERS)

    async def _read_photo(self, request):
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > PHOTO_UPLOAD_LIMIT:
                return error("request_too_large", "Choose a photo no larger than 5 MB.", 413)
            data.extend(chunk)
        try:
            return await anyio.to_thread.run_sync(normalize_photo, data)
        except ValueError as exc:
            return error("invalid_photo", str(exc), 400)

    async def _summary(self, pet_id, days):
        try:
            query = WindowQuery(cat_id=pet_id, days=days)
        except ValidationError:
            return error("invalid_arguments", "Choose a report range from 1 to 90 days.", 400)
        try:
            result = await self.gateway.call(bearer_context.get(), "get_vet_summary", query.model_dump())
            content = result["structuredContent"]
            if result["is_error"]:
                if content.get("error", {}).get("code") == "not_found":
                    return error("not_found", "Pet not found in this household.", 404)
                return error("report_unavailable", "Unable to read the veterinary summary.", 503)
        except Exception:
            return error("report_unavailable", "Unable to read the veterinary summary.", 503)
        return report_html(content, identity.get().timezone)

    async def download_report(self, request):
        report = await self._summary(request.path_params["pet_id"], request.query_params.get("days", 30))
        if isinstance(report, Response):
            return report
        return Response(report, media_type="text/html", headers={
            **PRIVATE_HEADERS,
            "Content-Disposition": 'attachment; filename="vet-report.html"',
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
        })

    async def email_report(self, request):
        if self.email is None:
            return error("email_unavailable", "Report email is not configured. You can download the report.", 503)
        try:
            payload = EmailReport.model_validate(await request.json())
            recipient = mailbox(payload.recipient)
        except (ValidationError, ValueError):
            return error("invalid_arguments", "Enter one email address and a range from 1 to 90 days.", 400)

        report = await self._summary(request.path_params["pet_id"], payload.days)
        if isinstance(report, Response):
            return report
        try:
            await anyio.to_thread.run_sync(self.email.send, recipient, report)
        except (smtplib.SMTPException, OSError):
            return error("email_unconfirmed", "Could not confirm email acceptance. Check before sending again.", 502)
        return JSONResponse({"status": "accepted"})
