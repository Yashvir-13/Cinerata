"""Presigned direct-upload route backed by StorageProtocol."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.api.auth import AuthUser, get_current_user
from app.api.deps import AppServices, get_services
from app.api.rate_limit import make_rate_limit_dependency
from app.services.storage import (
    StorageNotConfiguredError,
    StorageUnavailableError,
    StorageValidationError,
    build_object_key,
    validate_presign_request,
)

router = APIRouter(prefix="/api/uploads", tags=["uploads"])
_presign_rate_limit = make_rate_limit_dependency(
    name="presign", max_requests=20, window_seconds=60.0
)


class PresignUploadRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str = Field(min_length=1, max_length=120)
    size_bytes: int
    purpose: str = Field(min_length=1, max_length=40)


class PresignUploadResponse(BaseModel):
    upload_url: str
    storage_key: str
    public_url: str


@router.post("/presign", response_model=PresignUploadResponse)
async def presign_upload(
    body: PresignUploadRequest,
    _user: AuthUser = Depends(get_current_user),  # noqa: B008
    _rl: None = Depends(_presign_rate_limit),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> PresignUploadResponse:
    """Validate file metadata and return a one-time direct upload URL."""
    try:
        validate_presign_request(
            filename=body.filename,
            content_type=body.content_type,
            size_bytes=body.size_bytes,
            purpose=body.purpose,
        )
        key = build_object_key(body.purpose, body.content_type)
        upload_url = await services.storage.presign_put(key, body.content_type, expires_s=600)
        public_url = services.storage.public_url(key)
    except StorageValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except (StorageNotConfiguredError, StorageUnavailableError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc

    return PresignUploadResponse(
        upload_url=upload_url,
        storage_key=key,
        public_url=public_url,
    )
