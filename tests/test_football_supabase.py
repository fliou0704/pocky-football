import unittest
from unittest.mock import Mock, patch
from datetime import datetime,timezone

from football_live import digest
from football_supabase import publish, PublicationError, PROJECT, main


class SupabaseTests(unittest.TestCase):
    def setUp(self):
        self.snapshot={'schemaVersion':1,'leagueId':668411840,'season':2026,'week':9,
          'matchups':[{'homeTeamId':1,'awayTeamId':2,'homeScore':1,'awayScore':0}],
          'lineups':{'week':9,'season':2026,'teams':{'1':[{'playerId':1,'points':1}],'2':[{'playerId':2,'points':0}]}},
          'adjustments':{'1':0,'2':0},'semantics':'fixture','baseGenerationId':'b'*64,'sourceFileHashes':{}}
        self.snapshot['snapshotId']=digest(self.snapshot)
        self.snapshot['fetchedAt']=datetime.now(timezone.utc).isoformat()
        self.meta={'mode':'live','generationId':'a'*64}
        self.row={'snapshot':self.snapshot,'revision':self.snapshot['snapshotId'],
                  'generation_id':self.meta['generationId'],'source_at':self.snapshot['fetchedAt'],'is_public':True}

    def response(self,value,status=200):return Mock(status_code=status,json=lambda:value)

    def run_publish(self,values):
        request=Mock(side_effect=[self.response(v) for v in values])
        result=publish(self.snapshot,self.meta,PROJECT,'c'*64,'sb_publishable_fixture',request)
        return result,request

    def test_registration_contains_only_scope_and_token_digest(self):
        from register_publisher import registration_sql
        from hashlib import sha256
        target = {'leagueId':4000000001,'season':2026}
        token = 'd'*64
        sql = registration_sql(target, token)
        self.assertIn('4000000001, 2026', sql)
        self.assertIn(sha256(token.encode()).hexdigest(), sql)
        self.assertNotIn(token, sql)
        with self.assertRaises(ValueError):
            registration_sql(target, 'short')

    def test_success_and_independent_public_readback(self):
        action,request=self.run_publish([{'action':'published'},[self.row]])
        self.assertEqual(action,'published')
        post, read = request.call_args_list
        self.assertEqual(post.args[0], 'POST')
        self.assertEqual(post.kwargs['json']['p_token'], 'c'*64)
        self.assertFalse(post.kwargs['allow_redirects'])
        self.assertEqual(read.args[0], 'GET')
        self.assertNotIn('c'*64, str(read))
        self.assertEqual(read.kwargs['headers']['apikey'], 'sb_publishable_fixture')
        self.assertEqual(read.kwargs['params']['league_id'], 'eq.668411840')
        self.assertEqual(read.kwargs['params']['season'], 'eq.2026')

    def test_retry_still_verifies_scope_and_generation(self):
        self.assertEqual(self.run_publish([{'action':'unchanged'},[self.row]])[0],'unchanged')
        with self.assertRaises(PublicationError):
            self.run_publish([{'action':'unchanged'},[{**self.row,'generation_id':'d'*64}]])

    def test_wrong_target_rejected_before_network(self):
        for change in [{'leagueId':2}, {'season':2025}]:
            snapshot = {**self.snapshot, **change}
            snapshot['snapshotId'] = digest({k:v for k,v in snapshot.items() if k not in ('snapshotId','fetchedAt')})
            request = Mock()
            with self.assertRaises(PublicationError):
                publish(snapshot,self.meta,PROJECT,'c'*64,'sb_publishable_fixture',request)
            request.assert_not_called()

    def test_stale_and_invalid_rejected(self):
        with self.assertRaises(PublicationError):self.run_publish([{'action':'stale'}])
        self.snapshot['week']=10
        with self.assertRaises(PublicationError):self.run_publish([])

    def test_failed_write_or_readback_not_reported_success(self):
        with self.assertRaises(PublicationError):self.run_publish([{'action':'published'},[]])
        request=Mock(return_value=self.response({},503))
        with self.assertRaises(PublicationError):
            publish(self.snapshot,self.meta,PROJECT,'c'*64,'sb_publishable_fixture',request)
        request.assert_called_once()

    def test_entrypoint_passes_scoped_token(self):
        import football_supabase as module
        with patch.object(module,'load_dotenv'), patch.object(module,'read',side_effect=[self.meta,self.snapshot]), patch.object(module,'validate'), patch.object(module,'publish',return_value='unchanged') as publish, patch.dict('os.environ', {'FOOTBALL_PUBLISH_TOKEN':'d'*64}):
            self.assertEqual(main(), 0)
            self.assertEqual(publish.call_args.args[3], 'd'*64)

    def test_entrypoint_validates_before_publication_and_handles_failure(self):
        import football_supabase as module
        with patch.object(module,'load_dotenv'),patch.object(module,'read',side_effect=[self.meta,self.snapshot]),patch.object(module,'validate') as validate,patch.object(module,'publish',side_effect=PublicationError()):
            self.assertEqual(main(),1);validate.assert_called_once()

    def test_sql_restricts_writes_and_serializes_publication(self):
        from pathlib import Path
        sql=(Path(__file__).resolve().parents[1]/'supabase/migrations/202611030001_football_live.sql').read_text()
        for requirement in ('enable row level security','using (is_public)','from public,anon,authenticated',
                            'to service_role','pg_advisory_xact_lock','v_source <= v_old.source_at'):
            self.assertIn(requirement,sql)
        self.assertEqual(sql.count('create policy '),1)


if __name__=='__main__':unittest.main()
