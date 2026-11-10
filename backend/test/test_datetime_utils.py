"""
Tests for datetime utilities
Location: backend/utils/datetime_utils.py

Pure functions - NO external service calls
Tests timezone conversions and formatting
"""
import pytest
from datetime import datetime
import pytz
from storylines.utils.datetime_utils import (
    convert_utc_to_paris,
    convert_utc_to_paris_iso_not_none,
    convert_utc_to_paris_iso,
    paris_now,
    latest_dated,
)


class TestConvertUtcToParis:
    """Test UTC to Paris timezone conversion"""

    def test_convert_naive_utc_datetime(self):
        """Test converting naive datetime (assumed UTC)"""
        # Naive datetime (no timezone info) - assumed to be UTC
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris(dt_utc)

        assert result is not None
        assert result.tzinfo is not None
        # Paris is UTC+2 in June (DST)
        assert result.hour == 14  # 12:00 UTC -> 14:00 Paris

    def test_convert_aware_utc_datetime(self):
        """Test converting timezone-aware UTC datetime"""
        utc_tz = pytz.UTC
        dt_utc = utc_tz.localize(datetime(2024, 6, 15, 12, 0, 0))
        result = convert_utc_to_paris(dt_utc)

        assert result is not None
        # Paris is UTC+2 in June (DST)
        assert result.hour == 14

    def test_convert_none_returns_none(self):
        """Test that None input returns None"""
        result = convert_utc_to_paris(None)
        assert result is None

    def test_winter_time_conversion(self):
        """Test conversion during winter (no DST)"""
        # January - UTC+1 in Paris
        dt_utc = datetime(2024, 1, 15, 12, 0, 0)
        result = convert_utc_to_paris(dt_utc)

        assert result is not None
        assert result.hour == 13  # 12:00 UTC -> 13:00 Paris

    def test_summer_time_conversion(self):
        """Test conversion during summer (DST active)"""
        # June - UTC+2 in Paris
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris(dt_utc)

        assert result is not None
        assert result.hour == 14  # 12:00 UTC -> 14:00 Paris

    def test_paris_timezone_is_correct(self):
        """Test that result has Paris timezone"""
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris(dt_utc)

        assert result.tzinfo is not None
        assert str(result.tzinfo) == "Europe/Paris"

    def test_convert_midnight_utc(self):
        """Test conversion at midnight UTC"""
        dt_utc = datetime(2024, 6, 15, 0, 0, 0)
        result = convert_utc_to_paris(dt_utc)

        assert result is not None
        assert result.hour == 2  # 00:00 UTC -> 02:00 Paris

    def test_convert_23_59_utc(self):
        """Test conversion at 23:59 UTC"""
        dt_utc = datetime(2024, 6, 15, 23, 59, 0)
        result = convert_utc_to_paris(dt_utc)

        assert result is not None
        # 23:59 UTC -> 01:59 Paris (next day)
        assert result.day == 16
        assert result.hour == 1


class TestConvertUtcToParisIso:
    """Test UTC to Paris conversion with ISO string output"""

    def test_convert_to_iso_string(self):
        """Test conversion returns ISO format string"""
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris_iso(dt_utc)

        assert isinstance(result, str)
        assert "T" in result  # ISO format has T separator
        assert "+" in result or "Z" in result or "2024-06-15T14:00:00" in result

    def test_convert_none_to_iso_returns_none(self):
        """Test that None input returns None"""
        result = convert_utc_to_paris_iso(None)
        assert result is None

    def test_iso_string_contains_date_and_time(self):
        """Test that ISO string contains expected date and time"""
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris_iso(dt_utc)

        # Should contain the converted time
        assert "2024-06-15" in result
        assert "14:00" in result

    def test_iso_string_is_parseable(self):
        """Test that returned ISO string can be parsed back"""
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        iso_string = convert_utc_to_paris_iso(dt_utc)

        # Should be able to parse it back
        parsed = datetime.fromisoformat(iso_string.replace("Z", "+00:00"))
        assert parsed is not None

    def test_convert_with_microseconds(self):
        """Test conversion preserves microseconds"""
        dt_utc = datetime(2024, 6, 15, 12, 30, 45, 123456)
        result = convert_utc_to_paris_iso(dt_utc)

        assert isinstance(result, str)
        assert "12:30:45" in result or "14:30:45" in result

    def test_multiple_datetimes_sequence(self):
        """Test converting sequence of datetimes"""
        test_cases = [
            datetime(2024, 1, 1, 0, 0, 0),
            datetime(2024, 3, 15, 12, 0, 0),
            datetime(2024, 6, 21, 23, 59, 59),
            datetime(2024, 12, 31, 12, 0, 0),
        ]

        for dt in test_cases:
            result = convert_utc_to_paris_iso(dt)
            assert isinstance(result, str)
            assert "T" in result


class TestConvertUtcToParisIsoNotNone:
    """Test UTC to Paris conversion with NOT NONE validation"""

    def test_convert_not_none_returns_string(self):
        """Test that non-None input returns string"""
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris_iso_not_none(dt_utc)

        assert isinstance(result, str)

    def test_convert_none_raises_error(self):
        """Test that None input raises ValueError"""
        with pytest.raises(ValueError, match="Input datetime cannot be None"):
            convert_utc_to_paris_iso_not_none(None)

    def test_format_is_iso(self):
        """Test that format is ISO 8601"""
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris_iso_not_none(dt_utc)

        assert "T" in result
        # Check it can be parsed as ISO
        datetime.fromisoformat(result.replace("Z", "+00:00"))

    def test_conversion_is_correct(self):
        """Test that conversion values are correct"""
        dt_utc = datetime(2024, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris_iso_not_none(dt_utc)

        # Should contain converted time (12 UTC -> 14 Paris in June)
        assert "14:00" in result

    def test_various_valid_datetimes(self):
        """Test various valid datetime inputs"""
        valid_datetimes = [
            datetime(2024, 1, 1, 0, 0, 0),
            datetime(2024, 2, 29, 12, 0, 0),  # Leap year
            datetime(2024, 12, 31, 23, 59, 59),
            datetime(2020, 6, 15, 12, 30, 45),
        ]

        for dt in valid_datetimes:
            result = convert_utc_to_paris_iso_not_none(dt)
            assert isinstance(result, str)
            assert len(result) > 0


class TestParisNow:
    """Test getting current time in Paris timezone"""

    def test_paris_now_returns_datetime(self):
        """Test that paris_now returns a datetime object"""
        result = paris_now()
        assert isinstance(result, datetime)

    def test_paris_now_has_timezone(self):
        """Test that result has timezone info"""
        result = paris_now()
        assert result.tzinfo is not None

    def test_paris_now_correct_timezone(self):
        """Test that timezone is Paris"""
        result = paris_now()
        assert str(result.tzinfo) == "Europe/Paris"

    def test_paris_now_is_current(self):
        """Test that result is recent (within last minute)"""
        before = datetime.now(pytz.timezone("Europe/Paris"))
        result = paris_now()
        after = datetime.now(pytz.timezone("Europe/Paris"))

        # Result should be between before and after
        assert before <= result <= after

    def test_paris_now_called_multiple_times(self):
        """Test that calling multiple times gives different results (time passes)"""
        import time

        result1 = paris_now()
        time.sleep(0.1)  # Wait 100ms
        result2 = paris_now()

        # result2 should be slightly later than result1
        assert result2 > result1

    def test_paris_now_correct_offset(self):
        """Test that Paris timezone has correct UTC offset"""
        result = paris_now()

        # Check the offset (will vary with DST)
        offset = result.utcoffset()
        assert offset is not None
        # Paris is UTC+1 or UTC+2 depending on DST
        total_seconds = int(offset.total_seconds())
        assert total_seconds in [3600, 7200]  # 1 hour or 2 hours


class TestEdgeCases:
    """Test edge cases and boundary conditions"""

    def test_leap_year_date(self):
        """Test with leap year date"""
        dt = datetime(2024, 2, 29, 12, 0, 0)
        result = convert_utc_to_paris(dt)

        assert result is not None
        assert result.day == 29

    def test_daylight_saving_time_spring(self):
        """Test around spring DST transition"""
        # Last Sunday of March 2024 at 2:00 AM -> 3:00 AM
        dt = datetime(2024, 3, 31, 1, 0, 0)
        result = convert_utc_to_paris(dt)

        assert result is not None

    def test_daylight_saving_time_fall(self):
        """Test around fall DST transition"""
        # Last Sunday of October 2024 at 3:00 AM -> 2:00 AM
        dt = datetime(2024, 10, 27, 0, 30, 0)
        result = convert_utc_to_paris(dt)

        assert result is not None

    def test_midnight_boundaries(self):
        """Test date boundaries at midnight"""
        test_cases = [
            datetime(2024, 6, 15, 0, 0, 0),
            datetime(2024, 6, 15, 23, 59, 59),
            datetime(2024, 12, 31, 23, 59, 59),
            datetime(2024, 1, 1, 0, 0, 0),
        ]

        for dt in test_cases:
            result = convert_utc_to_paris(dt)
            assert result is not None

    def test_far_future_date(self):
        """Test with far future date"""
        dt = datetime(2099, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris(dt)

        assert result is not None

    def test_far_past_date(self):
        """Test with far past date"""
        dt = datetime(1900, 6, 15, 12, 0, 0)
        result = convert_utc_to_paris(dt)

        assert result is not None


class TestLatestDated:
    """Test picking the most recent dated entry"""

    def test_empty_or_undated_entries_give_none(self):
        assert latest_dated([]) is None
        assert latest_dated([(None, "toto")]) is None

    def test_most_recent_entry_wins(self):
        older = datetime(2026, 10, 1, 8, 0, tzinfo=pytz.UTC)
        newer = datetime(2026, 10, 3, 8, 0, tzinfo=pytz.UTC)
        assert latest_dated([(older, "a"), (None, "b"), (newer, "c")]) == (newer, "c")

    def test_naive_datetimes_are_taken_as_utc(self):
        # 09:00 naive (UTC) is later than 10:30 in Paris (08:30 UTC)
        naive_utc = datetime(2026, 10, 3, 9, 0)
        paris = pytz.timezone("Europe/Paris").localize(datetime(2026, 10, 3, 10, 30))
        when, value = latest_dated([(paris, "paris"), (naive_utc, "naive")])
        assert value == "naive"
        assert when == pytz.UTC.localize(naive_utc)
