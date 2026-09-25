from minio import Minio
from minio.error import S3Error
import io
import os
from typing import Optional
import uuid
from utils.config import get_config
from utils.logging_config import get_logger

logger = get_logger(__name__)

# Configurable bucket names
ATTACHMENTS_BUCKET = "storylines-attachments"
THUMBNAILS_BUCKET = "storylines-thumbnails"

# MinIO client instance
minio_client: Optional[Minio] = None


def connect_to_minio():
    """Create MinIO client connection"""
    global minio_client
    config = get_config()
    endpoint = config.get("minio", "ENDPOINT")
    access_key = config.get("minio", "ACCESS_KEY")
    secret_key = config.get("minio", "SECRET_KEY")
    secure = config.get("minio", "SECURE").lower() == "true"
    # Garage requires the client region to match its configured s3_region
    # ("garage" by default) or request signatures are rejected.
    region = config.get("minio", "REGION", default="garage")

    logger.info(f"Connecting to object storage at {endpoint}")

    minio_client = Minio(
        endpoint=endpoint,
        access_key=access_key,
        secret_key=secret_key,
        secure=secure,
        region=region,
    )

    logger.info(" - Connected to object storage server successfully.")

    ensure_bucket_exists(ATTACHMENTS_BUCKET)
    ensure_bucket_exists(THUMBNAILS_BUCKET)


def get_minio_client() -> Minio:
    if minio_client is None:
        raise Exception("MinIO client is not initialized. Call connect_to_minio() first.")
    return minio_client


def ensure_bucket_exists(bucket_name: str) -> bool:
    """Ensure the bucket exists, create if not."""
    if minio_client is None:
        raise Exception("MinIO client is not initialized. Call connect_to_minio() first.")
    try:
        client = get_minio_client()
        logger.info(f" - Ensuring bucket exists: {bucket_name}")
        if client.bucket_exists(bucket_name):
            logger.info(f" -  Bucket {bucket_name} already exists.")
            return True
        # Garage doesn't implement S3 CreateBucket (buckets are provisioned out-of-band
        # via the garage-init bootstrap), so this only helps against a real MinIO/AWS backend.
        resp = client.make_bucket(bucket_name)
        logger.info(f" - Created bucket: {bucket_name} (response: {resp})")
        return True
    except S3Error as e:
        logger.error(f"Error ensuring bucket exists: {e}")
        return False


def upload_file(
    file_data: bytes,
    filename: str,
    content_type: str,
    bucket_name: str = ATTACHMENTS_BUCKET,
) -> Optional[str]:
    """Upload file to MinIO and return the object key."""
    try:
        client = get_minio_client()

        # Generate unique object key
        file_extension = os.path.splitext(filename)[1]
        object_key = f"{uuid.uuid4()}{file_extension}"

        # Upload file
        client.put_object(
            bucket_name=bucket_name,
            object_name=object_key,
            data=io.BytesIO(file_data),
            length=len(file_data),
            content_type=content_type,
        )

        return object_key
    except S3Error as e:
        print(f"Error uploading file: {e}")
        return None


def download_file(object_key: str, bucket_name: str = ATTACHMENTS_BUCKET) -> Optional[bytes]:
    """Download file from MinIO."""
    response = None
    try:
        client = get_minio_client()
        response = client.get_object(bucket_name, object_key)
        return response.read()
    except S3Error as e:
        print(f"Error downloading file: {e}")
        return None
    finally:
        if response is not None:
            response.close()
            response.release_conn()


def delete_file(object_key: str, bucket_name: str = ATTACHMENTS_BUCKET) -> bool:
    """Delete file from MinIO."""
    try:
        client = get_minio_client()
        client.remove_object(bucket_name, object_key)
        return True
    except S3Error as e:
        print(f"Error deleting file: {e}")
        return False


def get_file_url(object_key: str, bucket_name: str = ATTACHMENTS_BUCKET) -> Optional[str]:
    """Get presigned URL for file download."""
    try:
        client = get_minio_client()
        return client.presigned_get_object(bucket_name, object_key, expires=3600)  # 1 hour
    except S3Error as e:
        print(f"Error getting file URL: {e}")
        return None
