"""The final validator must check older issues too, not only the newest one."""
import copy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import generate_weekly_reference_brief as week
from validate_batch5 import validate_weekly


class WeeklyIntegrity(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads((ROOT / 'data/briefs/weekly-reference-briefs.json').read_bytes())
        self.new, self.old = self.doc['briefs'][-2:]

    def test_known_pending_editions_are_not_approvals(self):
        validate_weekly(self.doc)
        for key, value in [('reviewStatus','approved'), ('reviewer','复核人'), ('historyStatus','snapshot'),
                           ('sourceVersion',self.new['sourceVersion'])]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_weekly({**self.doc,'briefs':[self.new,{**self.old,key:value}]})

    def test_prior_missing_urls_and_after_cutoff_replacements_are_rejected(self):
        for key, field, replacement in [('curatedDynamics','url',''),('pressAndAgencyViews','url',''),
                                        ('curatedDynamics','sourceDate','2026-12-04')]:
            bad=copy.deepcopy(self.doc); bad['briefs'][-1][key][0][field]=replacement
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_weekly(bad)
        self.old['fuelAndHydroTable']=self.new['fuelAndHydroTable']
        with self.assertRaises(ValueError):
            validate_weekly(self.doc)

    def test_new_issue_requires_bound_approval_and_all_windows_but_not_a_positive_reminder_count(self):
        # This synthetic issue exists only in memory. A confirmed empty calendar is not missing evidence.
        issue = {k:copy.deepcopy(v) for k,v in self.new.items() if k not in ('correction','reviewStatus')}
        issue['calendarAntiOmissionChecklist'].update(items=[],pendingCount=0)
        issue['windowStart']='2026-12-05'; issue['windowEnd']=issue['compiledDate']='2026-12-11'
        issue['calendarAntiOmissionChecklist']['referenceDate']='2026-12-11'
        issue['curatedDynamics'][0]['date']='2026-12-11'
        issue['briefId']='WEEKLY-2026-W50'
        def checked():
            return dict(issue,reviewStatus='approved',reviewer='Fixture Reader',preparedOn='2026-12-12',
                        reviewedOn='2026-12-12', approvedSha256=week._issue_sha256(issue))
        def doc():
            return dict(self.doc,updatedAt=issue['windowEnd'],antiOmissionPendingCount=0,briefs=[checked(),self.old])
        # Archived IDs are protected; run new-issue checks directly on this temporary payload.
        from validate_batch5 import validate_new_week
        validate_new_week(checked())
        edited=checked();edited['keyTakeaways']=['改稿']
        with self.assertRaises(ValueError):validate_new_week(edited)
        for k,v in [('approvedSha256',''), ('reviewer','匿名'),('preparedOn','2026-12-09')]:
            with self.subTest(key=k),self.assertRaises(ValueError):validate_new_week({**checked(),k:v})
        issue['fuelAndHydroTable'][0]['latestPeriod']='2026-12-12'
        with self.assertRaises(ValueError):validate_new_week(checked())
        with self.assertRaises(ValueError):validate_weekly(doc())

    def test_invalid_planned_window_and_old_version_changes_are_caught(self):
        for key,bad in [('expectedWindow','None 至 None'),('officialUrl',''),('expectedWindow','2026-12-11 至 2026-12-10')]:
            tmp=copy.deepcopy(self.doc);tmp['briefs'][-2]['calendarAntiOmissionChecklist']['items'][0][key]=bad
            with self.subTest(key=key),self.assertRaises(ValueError):validate_weekly(tmp)
        self.new['policyHighlights'][0]['reviewedOn']='2026-12-11'
        with self.assertRaises(ValueError):validate_weekly(self.doc)

    def test_view_addendum_is_bound_to_exact_archive_row_and_source_version(self):
        from weekly_reading import reading_notes
        notes=reading_notes(self.doc)
        self.assertEqual(len(notes),1)
        note=notes[0]
        self.assertEqual((note['briefId'],note['reviewStatus']),('WEEKLY-2026-W50','pending'))
        self.assertIn('average of $85/bbl in 2027 from $96/bbl in 2026',note['claim'])
        for key in ('sourceVersion','publication','claim','url','reviewStatus'):
            with self.subTest(key=key),self.assertRaises(ValueError):
                reading_notes(self.doc,[{**note,key:'changed'}])
        self.new['pressAndAgencyViews'][3]['claim']='另一段原文'
        with self.assertRaises(ValueError):reading_notes(self.doc)
