import { useEffect, useRef, useState } from 'react';
import { ApiError, jsonRequest } from '../lib/api';
import { isChatReply, presentReply } from '../lib/reply';
import type { Card, ObservationPhotoPrompt } from '../types/care';
import type { ChatReply, ChatRequest, Message } from '../types/chat';
import type { PetProfile, PetRequest } from '../types/pet';
import type { Session } from '../types/session';

export function useChat() {
  const [household, setHousehold] = useState<{
    cats: PetProfile[];
    catId: string;
  }>({
    cats: [],
    catId: '',
  });
  const [recorders, setRecorders] = useState<string[]>([]);
  const [recorder, setRecorder] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [preview, setPreview] = useState<{ card: Card; version: number }>();
  const [observationPhoto, setObservationPhoto] =
    useState<ObservationPhotoPrompt>();
  const promptedEvents = useRef(new Set<string>());
  const [draft, setDraft] = useState('');
  const [connection, setConnection] = useState<
    'Connecting…' | 'Ready' | 'Offline'
  >('Connecting…');
  const [reportEmailEnabled, setReportEmailEnabled] = useState(false);
  const [mode, setMode] = useState('Local chat preview');
  const [status, setStatus] = useState('');
  const [retryVisible, setRetryVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [pendingPet, setPendingPet] = useState<PetRequest>();
  const running = useRef(false);
  const conversation = useRef<string | undefined>(undefined);
  const pending = useRef<ChatRequest | undefined>(undefined);
  const input = useRef<HTMLTextAreaElement>(null);
  const focusComposer = useRef(false);

  function updateCats(cats: PetProfile[], selected?: string) {
    setHousehold((previous) => {
      const wanted = selected ?? previous.catId;
      const profiles = cats.filter(
        (cat) => typeof cat.cat_id === 'string' && typeof cat.name === 'string',
      );
      return {
        cats: profiles,
        catId: profiles.some((cat) => cat.cat_id === wanted)
          ? wanted
          : profiles.length === 1
            ? profiles[0].cat_id
            : '',
      };
    });
  }

  function requireLogin() {
    setConnection('Offline');
    setLoginOpen(true);
  }

  async function connect() {
    if (running.current) return;
    running.current = true;
    setConnection('Connecting…');
    setRetryVisible(false);
    setStatus('Connecting to the household care service…');
    try {
      const data = await jsonRequest<Session>('/api/chat/session');
      if (!Array.isArray(data.cats))
        throw new Error('Unable to load the household’s pet profiles.');
      if (Array.isArray(data.recorders)) {
        const names = data.recorders;
        setRecorders(names);
        setRecorder((name) => (names.includes(name) ? name : ''));
      }
      updateCats(data.cats);
      setReportEmailEnabled(data.report_email_enabled === true);
      conversation.current =
        pending.current?.conversation_id ??
        conversation.current ??
        data.conversation_id;
      setConnection('Ready');
      setMode(data.mode_label || 'Local simulated Alexa experience');
      setStatus(
        pending.current
          ? 'Reconnected. Retry the same message to check its result.'
          : '',
      );
      setRetryVisible(Boolean(pending.current));
    } catch (error) {
      if (error instanceof ApiError && error.requiresLogin) requireLogin();
      setConnection('Offline');
      setStatus(error instanceof Error ? error.message : 'Unable to connect.');
      setRetryVisible(true);
    } finally {
      running.current = false;
    }
  }

  useEffect(() => {
    void connect();
  }, []);

  function beginRequest() {
    running.current = true;
    setBusy(true);
  }

  function endRequest() {
    running.current = false;
    setBusy(false);
  }

  function receiveReply(data: ChatReply) {
    if (data.conversation_id) conversation.current = data.conversation_id;
    const reply = presentReply(data);
    if (reply.card) {
      const card = reply.card;
      setPreview((previous) => ({
        card,
        version: (previous?.version ?? 0) + 1,
      }));
    }
    for (const item of data.results) {
      const result = item.structuredContent;
      if (Array.isArray(result?.cats)) updateCats(result.cats);
      if (
        (item.tool === 'add_cat' || item.tool === 'update_cat') &&
        result?.cat?.cat_id &&
        typeof result.cat.name === 'string'
      ) {
        const cat = result.cat;
        setHousehold((previous) => ({
          cats: previous.cats.some((item) => item.cat_id === cat.cat_id)
            ? previous.cats.map((item) =>
                item.cat_id === cat.cat_id ? cat : item,
              )
            : [...previous.cats, cat],
          catId: item.tool === 'add_cat' ? cat.cat_id : previous.catId,
        }));
      }
    }
    if (Array.isArray(data.cats)) updateCats(data.cats);
    const conversationId = data.conversation_id;
    let photoOffer: ObservationPhotoPrompt | undefined;
    if (conversationId) {
      for (const item of data.results) {
        const result = item.structuredContent;
        const event = result?.event;
        if (
          item.tool !== 'log_health_event' ||
          item.is_error ||
          !result?.logged ||
          !event?.event_id ||
          ![
            'vomiting',
            'diarrhea',
            'litter',
            'stool',
            'coughing',
            'sneezing',
            'limping',
            'appetite',
            'energy',
          ].includes(event.event_type) ||
          promptedEvents.current.has(event.event_id)
        )
          continue;
        promptedEvents.current.add(event.event_id);
        photoOffer = {
          conversationId,
          eventId: event.event_id,
          eventType: event.event_type,
          warnings:
            result.red_flags?.map((flag) => flag.recommended_wording) ?? [],
        };
        break;
      }
    }
    setMessages((previous) => [...previous, { ...reply.message, photoOffer }]);
    return reply.card;
  }

  async function send(text: string, retry = false) {
    if (running.current || connection !== 'Ready' || pendingPet) return;
    if (!retry) {
      const message = text.trim();
      if (pending.current || !message) return;
      pending.current = {
        message,
        request_id: crypto.randomUUID(),
        ...(recorder && { recorded_by: recorder }),
        ...(household.catId && { cat_id: household.catId }),
        ...(conversation.current && { conversation_id: conversation.current }),
      };
      setMessages((previous) => [...previous, { role: 'user', text: message }]);
      setDraft('');
    }
    const request = pending.current;
    if (!request) return;
    beginRequest();
    setRetryVisible(false);
    setStatus('Purr Nanny is checking the shared record…');
    try {
      const data = await jsonRequest<ChatReply>('/api/chat', request);
      if (!isChatReply(data))
        throw new Error('The service response is incomplete.');
      const card = receiveReply(data);
      pending.current = undefined;
      focusComposer.current = true;
      setStatus('');
      return card;
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.requiresLogin) requireLogin();
        if (isChatReply(error.partial)) receiveReply(error.partial);
      }
      setStatus(
        error instanceof Error && error.name === 'AbortError'
          ? 'The request took too long. Its outcome is unknown; retry the same message to check.'
          : error instanceof Error
            ? error.message
            : 'Connection lost. Retry the same message.',
      );
      setRetryVisible(true);
    } finally {
      endRequest();
    }
  }

  function resetConversation(
    message = 'New conversation. Saved care records stay available.',
  ) {
    conversation.current = undefined;
    pending.current = undefined;
    setObservationPhoto(undefined);
    setMessages([]);
    setPreview(undefined);
    setDraft('');
    setStatus(message);
    setRetryVisible(false);
    focusComposer.current = true;
    input.current?.focus();
  }

  function chooseCat(catId: string) {
    setHousehold((previous) => ({ ...previous, catId }));
    resetConversation();
  }

  async function savePet(request: PetRequest) {
    if (running.current || connection !== 'Ready' || pending.current)
      return false;
    setPendingPet(request);
    beginRequest();
    try {
      const { cat } = await jsonRequest<{ cat: PetProfile }>(
        '/api/pets',
        request,
      );
      if (!cat?.cat_id || typeof cat.name !== 'string')
        throw new Error('Could not confirm the saved profile. Retry to check.');
      setHousehold((previous) => ({
        cats: [
          ...previous.cats.filter((item) => item.cat_id !== cat.cat_id),
          cat,
        ],
        catId: cat.cat_id,
      }));
      setPendingPet(undefined);
      resetConversation(
        `${cat.name} was added. You can start recording their care.`,
      );
      return true;
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 400 || error.status === 409)
          setPendingPet(undefined);
        if (error.requiresLogin) requireLogin();
      }
      throw error;
    } finally {
      endRequest();
    }
  }

  async function login(password: string) {
    await jsonRequest('/api/chat/login', { password });
    setLoginOpen(false);
    await connect();
  }

  const disabled =
    busy || connection !== 'Ready' || Boolean(pending.current || pendingPet);

  useEffect(() => {
    if (!disabled && focusComposer.current) {
      input.current?.focus();
      focusComposer.current = false;
    }
  });

  return {
    ...household,
    recorders,
    recorder,
    setRecorder,
    messages,
    preview,
    draft,
    setDraft,
    input,
    connection,
    mode,
    reportEmailEnabled,
    observationPhoto,
    openObservationPhoto: setObservationPhoto,
    skipObservationPhoto: (eventId: string) =>
      setMessages((previous) =>
        previous.map((message) =>
          message.role === 'assistant' &&
          message.photoOffer?.eventId === eventId
            ? { ...message, photoOffer: undefined }
            : message,
        ),
      ),
    dismissObservationPhoto: () => setObservationPhoto(undefined),
    status,
    retryVisible,
    busy,
    disabled,
    loginOpen,
    setLoginOpen,
    pendingPet,
    send,
    login,
    chooseCat,
    resetConversation,
    savePet,
    canAddPet: !busy && connection === 'Ready' && !pending.current,
    retry: () =>
      connection === 'Ready' && pending.current ? send('', true) : connect(),
  };
}
