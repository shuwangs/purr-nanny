const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { SourceTextModule } = require('node:vm');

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
  let downloadName;
  let downloadedBlob;
  window.URL.createObjectURL = (blob) => {
    downloadedBlob = blob;
    return 'blob:mock';
  };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () {
    downloadName = this.download;
  };


  const reply = {
    reply: '<img src=x onerror=alert(1)>',
    conversation_id: 'conversation-1',
    results: [
      {
        tool: 'get_today',
        structuredContent: {
          schema_version: '1.0',
          events: [{ event_id: 'vomit-photo', event_type: 'vomiting' }],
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
    const body =
      typeof options.body === 'string'
        ? JSON.parse(options.body)
        : options.body;
    fetches.push({ url, body, options });
    const response = (data, status = 200) => ({
      ok: status === 200,
      status,
      json: async () => data,
    });
    if (url === '/api/observations/vomit-photo/photo') {
      return {
        ok: true,
        headers: { get: () => 'image/jpeg' },
        blob: async () => new window.Blob(['fixture'], { type: 'image/jpeg' }),
      };
    }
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
            report_email_enabled: true,
          })
        : response({ error: 'unauthorized' }, 401);
    }
    if (url === '/api/chat') {
      chatAttempts++;
      if (chatAttempts === 1) throw new Error('Network response lost');
      if (!authorized) return response({ error: 'unauthorized' }, 401);
      if (
        body.message === 'Luna has diarrhea' ||
        body.message === 'Adding symptom details'
      ) {
        return response({
          ...reply,
          conversation_id: 'symptom-session',
          results: [
            {
              tool: 'log_health_event',
              structuredContent: {
                logged: true,
                event: { event_id: 'diarrhea-event', event_type: 'diarrhea' },
                red_flags: [
                  {
                    rule_id: 'test',
                    level: 'urgent',
                    recommended_wording: 'Review this with a veterinarian.',
                  },
                ],
              },
            },
          ],
        });
      }
      if (/veterinary summary/i.test(body.message)) {
        return response({
          ...reply,
          results: [{
            tool: 'get_vet_summary',
            structuredContent: {
              schema_version: '1.0',
              cat: { cat_id: 'new-pet', name: 'Luna' },
              timeline: [],
            },
          }],
        });
      }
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
    if (
      url ===
      '/api/chat/sessions/symptom-session/observations/diarrhea-event/photo'
    ) {
      return response({ saved: true });
    }
    if (url === '/api/pets/new-pet/report/email')
      return response({ status: 'accepted' });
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
    const modules = new Map();
    function loadModule(file) {
      if (modules.has(file)) return modules.get(file);
      const module = new SourceTextModule(fs.readFileSync(file, 'utf8'), {
        context: dom.getInternalVMContext(),
        identifier: file,
        async importModuleDynamically(specifier, owner) {
          const imported = resolve(specifier, owner);
          if (imported.status === 'unlinked') await imported.link(resolve);
          if (imported.status === 'linked') await imported.evaluate();
          return imported;
        },
      });
      modules.set(file, module);
      return module;
    }
    function resolve(specifier, owner) {
      return loadModule(path.resolve(path.dirname(owner.identifier), specifier));
    }
    const entry = loadModule(path.join(dist, bundle.replace('/chat-assets/', '')));
    await entry.link(resolve);
    await entry.evaluate();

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
    assert.match(assistant.textContent, /Delivery and reading are unconfirmed/);
    assert.doesNotMatch(assistant.textContent, /Is your cat lethargic/);
    assert.equal(
      assistant.querySelector('.message-text').textContent,
      reply.reply,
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
    await until(() => sent.some(({ method }) => method === 'purr-nanny/observation-photo'));
    const cardPhoto = sent.find(({ method }) => method === 'purr-nanny/observation-photo');
    assert.equal(cardPhoto.params.eventId, 'vomit-photo');
    assert.match(cardPhoto.params.source, /^data:image\/jpeg;base64,/);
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
    const reportDialog = () => document.querySelector('.care-report-dialog');
    const closeReport = () => [...reportDialog().querySelectorAll('button')]
      .find((button) => button.textContent === 'Close').click();
    await until(() => reportDialog()?.open);
    assert.equal(reportDialog().querySelector('iframe').title, 'Today’s care');
    assert.match(reportDialog().textContent, /Download PDF/);
    const downloadPdf = () => [...reportDialog().querySelectorAll('button')]
      .find((button) => button.textContent === 'Download PDF').click();
    downloadPdf();
    await until(() => downloadName === 'todays-care.pdf');
    assert.equal(downloadedBlob.type, 'application/pdf');
    closeReport();
    await until(() => !reportDialog());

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
    assert.equal(document.querySelector('.sidebar input[type=file]'), null);
    const photo = new window.File(['test image'], 'luna.jpg', {
      type: 'image/jpeg',
    });
    assert.equal(document.querySelector('.sidebar .pet-files'), null);
    byId('vet-shortcut').click();
    await until(() => reportDialog()?.open);
    assert.equal(reportDialog().querySelector('iframe').title, 'Veterinary summary');
    downloadPdf();
    await until(() => downloadName === 'vet-summary.pdf');
    const signature = await new Promise((resolve, reject) => {
      const reader = new window.FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(downloadedBlob.slice(0, 8));
    });
    assert.match(signature, /^%PDF-/);
    assert.match(reportDialog().textContent, /Download PDF/);
    const period = byId('vet-report-days');
    period.value = '7';
    period.dispatchEvent(new window.Event('change', { bubbles: true }));
    const report = document.querySelector(
      '[aria-label="Veterinary report for Luna"]',
    );
    const recipient = byId('vet-report-email');
    Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    ).set.call(recipient, 'vet@example.test');
    recipient.dispatchEvent(new window.Event('input', { bubbles: true }));
    report
      .querySelector('form')
      .dispatchEvent(
        new window.Event('submit', { bubbles: true, cancelable: true }),
      );
    await until(() =>
      report.textContent.includes('The mail server accepted the report.'),
    );
    assert.deepEqual(requests('/api/pets/new-pet/report/email'), [
      { days: 7, recipient: 'vet@example.test' },
    ]);

    closeReport();
    await until(() => !reportDialog());
    typeMessage('Luna has diarrhea');
    submit('chat-form');
    const dialog = () => byId('observation-photo-dialog');
    await until(() =>
      document.querySelector('.observation-photo-offer button'),
    );
    const offer = document.querySelector(
      '.message.assistant:last-child .observation-photo-offer',
    );
    assert.match(
      offer.textContent,
      /Do you want to add a photo to this observation/,
    );
    assert.equal(dialog(), null);
    offer.querySelector('button').click();
    await until(() => dialog()?.open);
    assert.match(
      dialog().querySelector('[role="alert"]').textContent,
      /Review this with a veterinarian/,
    );
    const observationInput = byId('observation-photo-file');
    Object.defineProperty(observationInput, 'files', { value: [photo] });
    observationInput.dispatchEvent(
      new window.Event('change', { bubbles: true }),
    );
    const observationUpload = dialog().querySelector(
      '[aria-label="Observation photo"]',
    );
    await until(() => observationUpload.querySelector('button'));
    observationUpload.querySelector('button').click();
    await until(() => observationUpload.textContent.includes('Photo saved.'));
    const attachment = fetches.find(({ url }) =>
      url.includes('/observations/diarrhea-event/photo'),
    );
    assert.equal(attachment.options.method, 'PUT');
    assert.equal(attachment.body, photo);
    dialog().querySelector('.pet-form-actions button').click();
    await until(() => !dialog());
    offer.querySelectorAll('button')[1].click();
    await until(() => !document.querySelector('.observation-photo-offer'));
    typeMessage('Adding symptom details');
    submit('chat-form');
    await until(() => !byId('send-message').disabled);
    assert.equal(dialog(), null);
    assert.equal(document.querySelector('.observation-photo-offer'), null);

    assert.ok(
      fetches.every((entry) => entry.options.credentials === 'same-origin'),
    );
  } finally {
    dom.window.close();
  }
});
