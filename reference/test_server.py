"""Focused deterministic checks of local task transitions."""
import unittest
from unittest.mock import patch
from server import Store, Problem

class ExpiryTest(unittest.TestCase):
    def test_late_approval_cannot_commit_and_cancel_is_available(self):
        store = Store()
        with patch('server.time.time', return_value=1000000):
            task = store.post('/assistant/ask', dict(ask='1', id='start-001', mode='propose', goal='Write a note.'))
            proposal = store.post(task['links']['answer'], dict(ask='1', id='answer-01', revision=task['revision'], answer='Never save this.'))
        with patch('server.time.time', return_value=1000301):
            self.assertEqual(store.get(proposal['task']), proposal)
            with self.assertRaises(Problem) as refusal:
                store.post(proposal['links']['approve'], dict(ask='1', id='approve-1', revision=proposal['revision']))
            self.assertEqual(refusal.exception.args[0], 409)
            app = store.apps['/assistant/ask']
            self.assertEqual(app.notes, {})
            data = dict(ask='1', id='cancel-01', revision=proposal['revision'])
            canceled = store.post(proposal['links']['cancel'], data)
            self.assertEqual(canceled['state'], 'canceled')
            self.assertEqual(store.post(proposal['links']['cancel'], data), canceled)
            self.assertEqual(app.notes, {})

if __name__ == '__main__':
    unittest.main()
