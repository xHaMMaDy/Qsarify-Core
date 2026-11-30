import base64
import argparse
import ipaddress
import json
import re
import secrets
from urllib.parse import urlsplit
from uuid import uuid4

from dotenv import dotenv_values
from playwright.sync_api import Error, expect, sync_playwright
import requests
from release_space import ROOT, authenticated_api


REPO = 'xHaMMaDy/qsarify-hf-staging'
PROJECT = 'uebxcpnqyfzqqfkpgjvk'


def make_session(*, with_password=False):
    backend = dotenv_values(ROOT / "backend/.env", interpolate=False)
    frontend = dotenv_values(ROOT / "frontend/.env.local", interpolate=False)
    origin = frontend['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/')
    if (urlsplit(origin).hostname != PROJECT + '.supabase.co'
            or urlsplit(backend['SUPABASE_URL']).hostname != PROJECT + '.supabase.co'):
        raise RuntimeError('QA credentials must belong to the QSARify Supabase project')
    key = backend['SUPABASE_SERVICE_ROLE_KEY']
    admin = {'apikey': key, 'Authorization': f'Bearer {key}'}
    auth = origin + '/auth/v1'
    email = f'hf-qsarify-check-{uuid4().hex[:15]}@example.net'
    password = secrets.token_urlsafe(26)
    created = requests.post(auth+'/admin/users', headers=admin, timeout=15,
                            json={'email':email,'password':password,'email_confirm':True})
    created.raise_for_status()
    uid = created.json()['id']
    try:
        response = requests.post(auth+'/token', headers={'apikey':frontend['NEXT_PUBLIC_SUPABASE_ANON_KEY']},
                                 params={'grant_type':'password'}, json={'email':email,'password':password}, timeout=15)
        response.raise_for_status()
        session = response.json()
        assert session['user']['id'] == uid
        account = (auth, admin, uid, session)
        return (*account, email, password) if with_password else account
    except Exception:
        requests.delete(auth+'/admin/users/'+uid, headers=admin, timeout=15).raise_for_status()
        raise


def check(public_origin=None, resolve_to=None):
    if public_origin:
        assert public_origin in {'https://www.qsarify.com', 'https://qsarify.com'}
        origin = public_origin
        authorization = None
        if not resolve_to:
            assert requests.get(origin + '/health', timeout=12).status_code == 200
    else:
        api = authenticated_api()
        info = api.space_info(REPO, timeout=12)
        assert info.private and info.host == 'https://xhammady-qsarify-hf-staging.hf.space'
        origin = info.host
        authorization = api._build_hf_headers()['authorization']
        assert requests.get(origin + '/health', timeout=12).status_code == 404
    auth, admin, uid, session, email, password = make_session(with_password=True)
    try:
        browser_check(origin, authorization, session, email, password, resolve_to)
    finally:
        requests.delete(auth+'/admin/users/'+uid, headers=admin, timeout=15).raise_for_status()
        print('Removed temporary QA account.',flush=True)


def browser_check(origin, authorization, session, email, password, resolve_to=None):
    encoded = 'base64-' + base64.urlsafe_b64encode(json.dumps(session,separators=(',', ':')).encode()).decode().rstrip('=')
    name = f'sb-{PROJECT}-auth-token'
    cookies = ([{'name':name,'value':encoded,'url':origin}] if len(encoded) < 3000 else [
        {'name':f'{name}.{i//3000}','value':encoded[i:i+3000],'url':origin}
        for i in range(0,len(encoded),3000)
    ])
    with sync_playwright() as playwright:
        args = [f'--host-resolver-rules=MAP {urlsplit(origin).hostname} {resolve_to}'] if resolve_to else []
        browser = playwright.chromium.launch(channel='chrome', headless=True, args=args)
        context = browser.new_context(viewport={'width': 1440, 'height': 900})

        def authorize(route):
            try:
                result = route.fetch(headers={**route.request.headers, 'authorization': authorization},
                                     max_redirects=0, timeout=25000)
                route.fulfill(response=result)
            except Error:
                try:
                    route.abort()
                except Error:
                    pass

        if authorization:
            context.route(origin + '/**', authorize)
        try:
            page = context.new_page()
            failed_assets = []
            page.on('response', lambda response: failed_assets.append(urlsplit(response.url).path)
                    if response.status >= 400 and response.url.startswith(origin + '/_next/static/') else None)
            response = page.goto(origin + '/login?next=/ADPredictModel', wait_until='load', timeout=45000)
            assert response and response.ok
            print('Loaded password sign-in screen.', flush=True)
            page.locator('input[name="email"]').fill(email)
            page.locator('input[name="password"]').fill(password)
            page.get_by_role('button', name='Sign in', exact=True).click()
            page.wait_for_url(origin + '/ADPredictModel', timeout=25000)
            print('Password sign-in returned to the prediction page.', flush=True)
            expect(page.locator('#smiles-input')).to_be_visible()
            page.locator('#smiles-input').fill('CCO')
            page.locator('#target-protein-select').select_option('AChE')
            with page.expect_response(lambda reply: reply.url == origin + '/api/predict',
                                      timeout=20000) as prediction:
                page.get_by_role('button', name='Predict Activity').click()
            payload = prediction.value.json()
            if not prediction.value.ok or payload.get('prediction') not in {'Active', 'Inactive'}:
                raise RuntimeError(f'Prediction failed with HTTP {prediction.value.status}: {payload.get("error","unknown")}')
            expect(page.get_by_text(payload['prediction'], exact=True).last).to_be_visible(timeout=15000)
            assert not failed_assets
            print('Verified password sign-in and built-in model prediction in the browser.', flush=True)
            context.unroute_all(behavior='wait')
            mobile = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
            if authorization:
                mobile.route(origin + '/**', authorize)
            mobile.add_cookies(cookies)
            mobile_page = mobile.new_page()
            mobile_response = mobile_page.goto(origin + '/ADPredictModel', wait_until='load', timeout=45000)
            assert mobile_response and mobile_response.ok
            expect(mobile_page.locator('#smiles-input')).to_be_visible()
            assert mobile_page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
            print('Verified the prediction page at a 390px mobile viewport.', flush=True)
        finally:
            context.unroute_all(behavior='wait')
            browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    origin = parser.add_mutually_exclusive_group()
    origin.add_argument('--live', action='store_true')
    origin.add_argument('--apex', action='store_true')
    parser.add_argument('--resolve-to', type=ipaddress.IPv4Address)
    args = parser.parse_args()
    try:
        public_origin = 'https://qsarify.com' if args.apex else 'https://www.qsarify.com' if args.live else None
        check(public_origin, args.resolve_to)
    except Exception as exc:
        network_code = re.search(r"net::ERR_[A-Z_]+", str(exc))
        print('Browser check stopped', type(exc).__name__, network_code.group(0) if network_code else '', flush=True)
        raise SystemExit(1)
