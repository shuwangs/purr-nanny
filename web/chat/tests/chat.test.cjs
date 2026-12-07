const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { JSDOM } = require('jsdom');

test('React chat preserves login, idempotent retries, safety signals, and care cards', async () => {
  const dist = path.resolve(__dirname, '../dist');
  const dom = new JSDOM(
    fs.readFileSync(path.join(dist, 'index.html'), 'utf8'),
    {
      url: 'http://127.0.0.1:8001/',
      runScripts: 'outside-only',
    },
  );
  const { window } = dom;
  const { document } = window;
  // jsdom implements the dialog element but lacks the native modal methods.
  window.HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
    this.dispatchEvent(new window.Event('close'));
  };
  const byId = (id) => document.getElementById(id);
  const fetches = [];
  let authorized = false;
  let chatAttempts = 0;
  let petAttempts = 0;

  const reply = {
    reply: 'Urgent guidance\n\n<img src=x onerror=alert(1)>',
    conversation_id: 'conversation-1',
    results: [
      {
        tool: 'get_today',
        structuredContent: {
          schema_version: '1.0',
          red_flags: [
            {
              rule_id: 'urgent',
              level: 'urgent',
              recommended_wording: 'Urgent guidance',
            },
            {
              rule_id: 'emergency',
              level: 'emergency',
              recommended_wording: 'Emergency guidance',
            },
          ],
          follow_up: [
            { field: 'blood', question: 'Was there blood?' },
            { field: 'lethargy', question: 'Is your cat lethargic?' },
          ],
          includes_sample_data: true,
          notification_status: { state: 'sent' },
        },
      },
    ],
  };
  window.fetch = async (url, options) => {
    const body = options.body && JSON.parse(options.body);
    fetches.push({ url, body, options });
    const response = (data, status = 200) => ({
      ok: status === 200,
      status,
      json: async () => data,
    });
    if (url === '/api/chat/login') {
      authorized = true;
      return response({ authenticated: true });
    }
    if (url === '/api/chat/session') {
      return authorized
        ? response({
            cats: [{ cat_id: 'miso', name: 'Miso' }],
            recorders: ['Shu', 'Alex'],
            mode_label: 'Local test',
          })
        : response({ error: 'unauthorized' }, 401);
    }
    if (url === '/api/chat') {
      chatAttempts++;
      if (chatAttempts === 1) throw new Error('Network response lost');
      if (!authorized) return response({ error: 'unauthorized' }, 401);
      return response(reply);
    }
    if (url === '/api/pets') {
      if (++petAttempts === 1) throw new Error('Response lost');
      return response({
        cat: {
          cat_id: 'new-pet',
          name: body.name,
          species: body.species,
          age: body.age,
          special_care: body.special_care,
        },
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  async function until(check) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail('UI did not reach expected state');
  }
  function submit(id) {
    byId(id).dispatchEvent(
      new window.Event('submit', { bubbles: true, cancelable: true }),
    );
  }
  function typeMessage(text) {
    const input = byId('message-input');
    Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    ).set.call(input, text);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  const requests = (url) =>
    fetches.filter((entry) => entry.url === url).map((entry) => entry.body);

  try {
    const bundle = document
      .querySelector('script[type="module"]')
      .getAttribute('src');
    assert.match(bundle, /^\/chat-assets\/assets\//);
    window.eval(
      fs.readFileSync(
        path.join(dist, bundle.replace('/chat-assets/', '')),
        'utf8',
      ),
    );

    await until(() => byId('login-dialog')?.open);
    byId('login-password').value = 'synthetic-chat-password-for-test';
    submit('login-form');
    await until(() => byId('connection').textContent === 'Ready');
    assert.equal(byId('login-password').value, '');
    assert.equal(byId('login-dialog').open, false);
    assert.deepEqual(requests('/api/chat/login'), [
      { password: 'synthetic-chat-password-for-test' },
    ]);
    assert.equal(window.localStorage.length, 0);
    assert.equal(window.sessionStorage.length, 0);
    assert.equal(byId('cat-select').value, 'miso');

    byId('recorder-select').value = 'Shu';
    byId('recorder-select').dispatchEvent(
      new window.Event('change', { bubbles: true }),
    );
    typeMessage('Miso vomited');
    await until(() => byId('message-input').value === 'Miso vomited');
    submit('chat-form');
    await until(() => !byId('retry-row').hidden);
    assert.equal(byId('send-message').disabled, true);
    byId('retry-message').click();
    await until(() => document.querySelector('#echo-content iframe'));
    const chat = requests('/api/chat');
    assert.equal(chat.length, 2);
    assert.deepEqual(chat[0], chat[1]);
    assert.equal(chat[1].cat_id, 'miso');
    assert.equal(chat[1].recorded_by, 'Shu');
    assert.equal(document.querySelectorAll('.message.user').length, 1);

    const assistant = document.querySelector('.message.assistant');
    assert.match(
      assistant.textContent,
      /Emergency guidance[\s\S]*Urgent guidance[\s\S]*Was there blood/,
    );
    assert.match(assistant.textContent, /Includes sample data/);
    assert.equal(assistant.textContent.match(/Urgent guidance/g).length, 1);
    assert.match(assistant.textContent, /Delivery and reading are unconfirmed/);
    assert.doesNotMatch(assistant.textContent, /Is your cat lethargic/);
    assert.equal(
      assistant.querySelector('.message-text').textContent,
      '<img src=x onerror=alert(1)>',
    );
    assert.equal(assistant.querySelector('img'), null);
    assert.equal(
      assistant.querySelector('.safety-signals').nextElementSibling.className,
      'message-text',
    );

    const frame = document.querySelector('#echo-content iframe');
    assert.equal(frame.getAttribute('src'), '/apps/today.html');
    assert.equal(frame.getAttribute('sandbox'), 'allow-scripts');
    const sent = [];
    frame.contentWindow.postMessage = (data) => sent.push(data);
    const emit = (source, details) =>
      window.dispatchEvent(
        new window.MessageEvent('message', {
          source,
          data: { jsonrpc: '2.0', ...details },
        }),
      );
    emit(window, { id: 'init', method: 'ui/initialize' });
    assert.equal(sent.length, 0);
    emit(frame.contentWindow, { id: 'init', method: 'ui/initialize' });
    assert.equal(sent[0].result.protocolVersion, '2026-01-26');
    emit(frame.contentWindow, { method: 'ui/notifications/initialized' });
    assert.equal(sent[2].method, 'ui/notifications/tool-result');
    assert.equal(sent[2].params.structuredContent.schema_version, '1.0');
    emit(frame.contentWindow, {
      method: 'ui/notifications/size-changed',
      params: { height: 999999 },
    });
    assert.equal(frame.style.height, '10000px');

    authorized = false;
    typeMessage('No blood');
    submit('chat-form');
    await until(() => byId('login-dialog').open);
    byId('login-password').value = 'synthetic-chat-password-for-test';
    submit('login-form');
    await until(() => byId('connection').textContent === 'Ready');
    byId('retry-message').click();
    await until(
      () => document.querySelectorAll('.message.assistant').length === 2,
    );
    const followUp = requests('/api/chat').slice(-2);
    assert.deepEqual(followUp[0], followUp[1]);
    assert.equal(followUp[1].conversation_id, 'conversation-1');

    byId('new-chat').click();
    await until(() => byId('welcome'));
    assert.equal(document.querySelector('#echo-content iframe'), null);
    assert.equal(byId('echo-empty').hidden, false);
    byId('today-shortcut').click();
    await until(() => document.querySelector('.message.assistant'));
    assert.equal(requests('/api/chat').at(-1).conversation_id, undefined);

    byId('add-pet').click();
    await until(() => byId('pet-dialog').open);
    byId('pet-name').value = '   ';
    submit('pet-form');
    assert.equal(petAttempts, 0);
    byId('pet-name').value = '  Luna  ';
    assert.deepEqual(
      Array.from(byId('pet-species').options, (option) => option.value),
      ['cat', 'dog'],
    );
    byId('pet-species').value = 'dog';
    byId('pet-age').value = '0.5';
    byId('pet-special-care').value = '  Use a slow feeder.  ';
    byId('pet-meals').value = '2';
    submit('pet-form');
    await until(() => byId('pet-submit').textContent === 'Retry save');
    assert.equal(byId('pet-name').disabled, true);
    assert.equal(byId('pet-species').disabled, true);
    assert.equal(byId('pet-age').disabled, true);
    assert.equal(byId('pet-special-care').disabled, true);
    assert.equal(byId('send-message').disabled, true);
    byId('pet-cancel').click();
    await until(() => !byId('pet-dialog').open);
    byId('add-pet').click();
    await until(() => byId('pet-dialog').open);
    submit('pet-form');
    await until(
      () => byId('cat-select').value === 'new-pet' && !byId('pet-dialog').open,
    );
    const pets = requests('/api/pets');
    assert.deepEqual(pets[0], pets[1]);
    assert.equal(pets[1].name, 'Luna');
    assert.equal(pets[1].species, 'dog');
    assert.match(
      byId('cat-select').selectedOptions[0].textContent,
      /Luna \(Dog\)/,
    );
    assert.equal(pets[1].meals_per_day, 2);
    assert.equal(pets[1].age, 0.5);
    assert.equal(pets[1].special_care, 'Use a slow feeder.');
    assert.match(
      document.querySelector('.pet-profile-details').textContent,
      /0\.5 years.*Use a slow feeder\./,
    );
    assert.match(byId('request-status').textContent, /Luna was added/);
    assert.equal(byId('send-message').disabled, false);
    assert.ok(
      fetches.every((entry) => entry.options.credentials === 'same-origin'),
    );
  } finally {
    dom.window.close();
  }
});
