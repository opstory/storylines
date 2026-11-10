import re

from storylines.routes.admin import build_user_search_query


class TestBuildUserSearchQuery:
    def test_no_search_matches_everyone(self):
        assert build_user_search_query(None) == {}
        assert build_user_search_query("") == {}
        assert build_user_search_query("   ") == {}

    def test_search_is_case_insensitive_and_trimmed(self):
        assert build_user_search_query("  Toto ") == {"user_id": {"$regex": "Toto", "$options": "i"}}

    def test_regex_characters_are_matched_literally(self):
        pattern = build_user_search_query("toto@tata.com")["user_id"]["$regex"]
        assert re.search(pattern, "toto@tata.com")
        assert not re.search(pattern, "toto@tataXcom")
        assert build_user_search_query("a.*")["user_id"]["$regex"] == re.escape("a.*")
