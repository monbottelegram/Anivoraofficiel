import tempfile
import unittest
from pathlib import Path

from database import Database
from parser import parse_media_caption


class DatabaseIndexTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db = Database(str(Path(self.temp_dir.name) / "anivora-test.sqlite3"), "test-secret", "anivora_test_bot")

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_index_stores_source_channel_and_message(self):
        parsed = parse_media_caption("Jujutsu Kaisen S1 E4 VF 1080p")
        self.assertIsNotNone(parsed)
        media_id = self.db.upsert_media(parsed, channel_id=-100123, message_id=42, file_id="file-42")
        row = self.db.get_by_id(media_id)
        self.assertEqual(row["channel_id"], -100123)
        self.assertEqual(row["message_id"], 42)

    def test_film_without_episode_number_is_in_catalog(self):
        parsed = parse_media_caption("A Silent Voice VF 1080p", is_photo=True)
        self.assertIsNotNone(parsed)
        self.assertEqual(parsed.kind, "Film")
        self.db.upsert_media(parsed, channel_id=-100123, message_id=43, poster_file_id="poster-43")
        catalog = self.db.catalog()
        self.assertEqual(len(catalog), 1)
        self.assertEqual(catalog[0]["kind"], "Film")
        self.assertEqual(catalog[0]["episodes"], 1)
        self.assertTrue(catalog[0]["episodeItems"][0]["deepLink"])

    def test_signed_deep_link_round_trip(self):
        parsed = parse_media_caption("One Piece S1 E1 VOSTFR 720p")
        media_id = self.db.upsert_media(parsed, channel_id=-100123, message_id=44)
        link = self.db.deep_link(media_id)
        self.assertEqual(link, f"https://t.me/anivora_test_bot?start=anivora_{media_id}_" + link.rsplit("_", 1)[1])
        payload = link.split("start=", 1)[1]
        self.assertEqual(self.db.verify_deep_link(payload), media_id)
        self.assertIsNone(self.db.verify_deep_link(payload[:-1] + ("0" if payload[-1] != "0" else "1")))


if __name__ == "__main__":
    unittest.main()
