from datetime import datetime
from typing import Optional
import pytz


def convert_utc_to_paris(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None

    paris_tz = pytz.timezone("Europe/Paris")
    utc_tz = pytz.UTC

    # If datetime is naive, assume it's UTC (MongoDB stores naive UTC)
    if dt.tzinfo is None:
        dt_utc = utc_tz.localize(dt)
    else:
        # If it's already timezone-aware, convert to UTC first
        dt_utc = dt.astimezone(utc_tz)

    # Convert UTC to Paris timezone
    return dt_utc.astimezone(paris_tz)


def convert_utc_to_paris_iso_not_none(dt: datetime) -> str:
    converted = convert_utc_to_paris(dt)
    if converted is None:
        raise ValueError("Input datetime cannot be None")
    return converted.isoformat()


def convert_utc_to_paris_iso(dt: Optional[datetime]) -> Optional[str]:
    converted = convert_utc_to_paris(dt)
    return converted.isoformat() if converted else None


def paris_now() -> datetime:
    return datetime.now(pytz.timezone("Europe/Paris"))
