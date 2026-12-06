"""Validate and normalize browser-uploaded observation photos."""

from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

PHOTO_UPLOAD_LIMIT = 5 * 1024 * 1024


def normalize_photo(data):
    try:
        with Image.open(BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as source:
            if source.width * source.height > 16_000_000 or getattr(source, "is_animated", False):
                raise ValueError("Choose a still photo with at most 16 megapixels.")
            photo = ImageOps.exif_transpose(source).convert("RGB")
            photo.thumbnail((640, 640), Image.Resampling.LANCZOS)
            photo.info.clear()
            output = BytesIO()
            photo.save(output, format="JPEG", quality=85)
            return output.getvalue()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise ValueError("Choose a valid JPEG, PNG, or WebP photo.") from exc
