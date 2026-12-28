import shutil
import tempfile
import unittest
from pathlib import Path
from release import ROOT, IMAGE, plan, publish


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for f in ('umbrel-app.yml', 'docker-compose.yml', 'README.md'):
            shutil.copy(ROOT / f, self.root)
        self.req = self.root / 'next-release.txt'
        old, self.next, _ = plan(self.root)
        major, minor, patch = map(int, old.split('.'))
        self.assertEqual(self.next, f'{major}.{minor}.{patch+1}')
        self.minor = f'{major}.{minor+1}.0'

    def test_bumps(self):
        for version, digit in [(self.next,'a'), (self.minor,'b')]:
            self.req.write_text(version+'\nRelease notes')
            pin = 'sha256:'+digit*64
            publish(self.root, IMAGE+version, pin)
            self.assertEqual(plan(self.root)[0], version)
            self.assertFalse(self.req.exists())
            self.assertEqual((self.root/'docker-compose.yml').read_text().count(IMAGE+version+'@'+pin), 2)
            self.assertIn('  Release notes', (self.root/'umbrel-app.yml').read_text())

    def test_refuse(self):
        with self.assertRaises(ValueError):
            publish(self.root, IMAGE+self.next, 'wrong')
        with self.assertRaises(ValueError):
            publish(self.root, IMAGE+'latest', 'sha256:'+'e'*64)
        self.req.write_text('0.0.0\nStale')
        with self.assertRaises(ValueError):
            plan(self.root)
