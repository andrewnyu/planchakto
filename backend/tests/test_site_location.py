import json
import pytest
from pydantic import ValidationError
from backend import planning_workflow as w
from backend.site_location import SiteStrategy as Strategy
from backend.store import LocalStore, Conflict


def session(store):
    s=w.create(store,'house')
    s=w.propose(store,s['id'],s['version'],'programme',value={'name':'Solar pilot','use':'Solar planning','requirements':[{'id':'roof','name':'Roof study','kind':'service'}]})
    return w.accept(store,s['id'],s['version'],s['proposals'][-1]['id'])


def strategy(location=None):
    return {'title':'Project site','rationale':'Location reference only','site_unavailable':True,'location':location}


def test_location_candidates_accept_undo_and_cas(tmp_path):
    store=LocalStore(str(tmp_path/'maps.sqlite3'));s=session(store)
    place={'source':'google_places','place_id':'pilot-place'}
    s=w.propose(store,s['id'],s['version'],'strategy',value=strategy(place))
    assert 'strategy' not in s['accepted']
    s=w.accept(store,s['id'],s['version'],s['proposals'][-1]['id'])
    assert s['accepted']['strategy']['location']==place
    first=s['version'];pin={'source':'user','latitude':14.5,'longitude':121.0,'basis':'Supplied coordinates'}
    s=w.propose(store,s['id'],s['version'],'strategy',value=strategy(pin))
    assert s['accepted']['strategy']['location']==place
    with pytest.raises(Conflict):w.propose(store,s['id'],first,'strategy',value=strategy(pin))
    s=w.accept(store,s['id'],s['version'],s['proposals'][-1]['id'])
    assert s['accepted']['strategy']['location']==pin
    s=w.travel(store,s['id'],s['version'],-1)
    assert s['accepted']['strategy']['location']==place
    saved=w.view(LocalStore(store.path),w.load(store,s['id']))
    assert saved['accepted']['strategy']['location']==place
    assert saved['site'] is None


@pytest.mark.parametrize('location',[
    {'source':'user','latitude':91,'longitude':121},
    {'source':'user','latitude':14,'longitude':float('nan')},
    {'source':'user','longitude':121},
    {'source':'google_places','place_id':''},
    {'source':'google_places','place_id':'has whitespace'},
    {'source':'google_places','place_id':'pilot','latitude':14,'longitude':121},
    {'source':'google_places','place_id':'pilot','formattedAddress':'Do not persist provider content'},
])
def test_invalid_or_persisted_provider_content_refused(location):
    with pytest.raises(ValidationError):Strategy.model_validate(strategy(location))


def test_missing_location_stays_missing():
    assert Strategy.model_validate(strategy()).location is None


def test_ai_cannot_invent_or_move_location(tmp_path):
    store=LocalStore(str(tmp_path/'maps.sqlite3'));s=session(store)
    invented={'source':'user','latitude':0,'longitude':0,'basis':'Invented by model'}
    def invented_llm(payload,system):yield json.dumps({'strategies':[strategy(invented)]})
    with pytest.raises(ValueError):w.propose(store,s['id'],s['version'],'strategy','Suggest a strategy',llm=invented_llm)
    def llm(payload,system):
        value=strategy();value.pop('location');yield json.dumps({'strategies':[value]})
    s=w.propose(store,s['id'],s['version'],'strategy','Suggest a strategy',llm=llm)
    assert s['proposals'][-1]['data'].get('location') is None
    place={'source':'google_places','place_id':'user-selected-place'}
    s=w.propose(store,s['id'],s['version'],'strategy',value=strategy(place))
    s=w.accept(store,s['id'],s['version'],s['proposals'][-1]['id'])
    s=w.propose(store,s['id'],s['version'],'strategy','Revise access',llm=llm)
    assert s['proposals'][-1]['data']['location']==place


def test_browser_key_config_is_explicit_and_not_cached(monkeypatch):
    from fastapi.testclient import TestClient
    from backend.main import app
    client=TestClient(app)
    monkeypatch.delenv('GOOGLE_MAPS_BROWSER_API_KEY',raising=False)
    monkeypatch.delenv('GOOGLE_MAPS_API_KEY',raising=False)
    assert client.get('/api/planning/maps-config').json()=={'api_key':None}
    monkeypatch.setenv('GOOGLE_MAPS_API_KEY','test-browser-fallback')
    assert client.get('/api/planning/maps-config').json()=={'api_key':'test-browser-fallback'}
    monkeypatch.setenv('GOOGLE_MAPS_BROWSER_API_KEY','test-restricted-browser-key')
    response=client.get('/api/planning/maps-config')
    assert response.json()=={'api_key':'test-restricted-browser-key'}
    assert response.headers['cache-control']=='no-store'
