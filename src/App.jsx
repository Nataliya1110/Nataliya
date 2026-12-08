import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GithubAuthProvider, GoogleAuthProvider, linkWithCredential, linkWithPopup, onAuthStateChanged,
  signInAnonymously, signInWithPopup, signInWithRedirect, linkWithRedirect, getRedirectResult,
  browserLocalPersistence, setPersistence
} from 'firebase/auth';
import {
  onValue, push, ref, serverTimestamp, update
} from 'firebase/database';
import {
  ArrowDownToLine, BadgeCheck, Check, CheckCheck, ChevronRight, Github,
  Leaf, LogOut, MessagesSquare, SendHorizontal, SmilePlus, Sparkles,
  Sprout, UsersRound, WifiOff
} from 'lucide-react';
import { auth, db } from './firebase';

const MESSAGES_PATH = 'greenLandChat/messages';
const USER_KEY = 'green-land-chat-nickname';

function GoogleLogo() {
  return (
    <svg className="google-logo" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.7c3.9-3.6 6-8.8 6-15Z"/>
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.7-5.1c-1.9 1.3-4.1 2-6.8 2-5.2 0-9.6-3.5-11.2-8.2H5.9v5.3A20 20 0 0 0 24 44Z"/>
      <path fill="#FBBC05" d="M12.8 27.8a12 12 0 0 1 0-7.6v-5.3H5.9a20 20 0 0 0 0 18.2l6.9-5.3Z"/>
      <path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.9-5.9A19.7 19.7 0 0 0 24 4 20 20 0 0 0 5.9 14.9l6.9 5.3C14.4 15.5 18.8 12 24 12Z"/>
    </svg>
  );
}

function formatTime(value) {
  if (!value) return 'щойно';
  return new Intl.DateTimeFormat('uk-UA', {
    hour: '2-digit', minute: '2-digit'
  }).format(new Date(value));
}

function formatDay(value) {
  const date = new Date(value || Date.now());
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Сьогодні';
  if (date.toDateString() === yesterday.toDateString()) return 'Вчора';
  return new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric', month: 'long', year: 'numeric'
  }).format(date);
}

function getAuthProviderLabel(user) {
  if (!user) return 'Перевіряємо профіль…';
  const providers = user.providerData || [];
  if (providers.some((provider) => provider.providerId === 'github.com')) {
    return `GitHub · ${user.displayName || user.email || 'акаунт'}`;
  }
  if (providers.some((provider) => provider.providerId === 'google.com')) {
    return `Google · ${user.displayName || user.email || 'акаунт'}`;
  }
  return user.isAnonymous ? 'Гість · анонімний вхід' : user.email || 'Профіль користувача';
}

function authDebug(level, event, details = {}) {
  const method = console[level] || console.log;
  method.call(console, `[GREEN LAND AUTH] [${new Date().toISOString()}] ${event}`, details);
}

function safeUserInfo(user) {
  return user ? {
    uid: user.uid?.slice(0, 8) + '…',
    isAnonymous: Boolean(user.isAnonymous),
    providers: (user.providerData || []).map((item) => item.providerId),
    emailVerified: Boolean(user.emailVerified)
  } : null;
}

function getSuggestedNickname(user) {
  if (!user || user.isAnonymous) return '';
  const githubProfile = user.providerData?.find((provider) => provider.providerId === 'github.com');
  const candidate = user.displayName || githubProfile?.displayName || user.email?.split('@')[0] || 'Учасник';
  return candidate.trim().replace(/\s+/g, ' ').slice(0, 24) || 'Учасник';
}

function App() {
  const [nickname, setNickname] = useState(() => localStorage.getItem(USER_KEY) || '');
  const [draftName, setDraftName] = useState('');
  const [user, setUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [authBusy, setAuthBusy] = useState('');
  const [showLatest, setShowLatest] = useState(false);
  const bottomRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const nearBottomRef = useRef(true);

  useEffect(() => {
    authDebug('info', 'Застосунок запущено. Перевіряємо результат OAuth redirect…');
    getRedirectResult(auth).then((result) => {
      if (result?.user) {
        authDebug('info', 'Отримано результат redirect-авторизації.', safeUserInfo(result.user));
      } else {
        authDebug('info', 'Активного результату OAuth redirect немає.');
      }
    }).catch((error) => {
      authDebug('error', 'Помилка завершення OAuth redirect.', { code: error?.code, message: error?.message });
      const detail = error?.code ? ` (${error.code})` : '';
      setConnectionError(`Не вдалося завершити вхід${detail}. ${error?.message || 'Спробуйте ще раз.'}`);
    });
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      authDebug('info', 'Firebase onAuthStateChanged спрацював.', safeUserInfo(currentUser));
      if (currentUser) {
        authDebug('success', 'Користувача підтверджено Firebase Authentication.', safeUserInfo(currentUser));
        setUser(currentUser);
        if (!currentUser.isAnonymous) {
          const savedNickname = localStorage.getItem(USER_KEY)?.trim();
          const chatNickname = savedNickname || getSuggestedNickname(currentUser);
          localStorage.setItem(USER_KEY, chatNickname);
          setNickname(chatNickname);
          setDraftName('');
          authDebug('success', 'OAuth-сесію відновлено — автоматично відкриваємо чат без додаткового підтвердження нікнейму.', {
            nicknameLength: chatNickname.length
          });
        }
        return;
      }
      authDebug('warn', 'Активної сесії немає. Починаємо анонімний вхід…');
      try {
        const result = await signInAnonymously(auth);
        authDebug('success', 'Анонімний вхід успішний.', safeUserInfo(result.user));
      } catch (error) {
        authDebug('error', 'Не вдалося виконати анонімний вхід.', { code: error?.code, message: error?.message });
        setConnectionError('Не вдалося під’єднатися. Перевірте, чи увімкнено Anonymous у Firebase Authentication.');
        setLoading(false);
      }
    }, (error) => {
      authDebug('error', 'Помилка слухача Firebase Authentication.', { code: error?.code, message: error?.message });
      setConnectionError(error.message || 'Помилка перевірки авторизації.');
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user || !nickname) return undefined;
    setLoading(true);
    const messagesRef = ref(db, MESSAGES_PATH);
    authDebug('info', 'Підключаємо слухач повідомлень Realtime Database.', { path: MESSAGES_PATH });
    const unsubscribe = onValue(messagesRef, (snapshot) => {
      const value = snapshot.val() || {};
      authDebug('success', 'Realtime Database: отримано оновлення повідомлень.', { count: Object.keys(value).length });
      const rows = Object.entries(value)
        .map(([id, message]) => ({ id, ...message }))
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      setMessages(rows);
      setLoading(false);
      setConnectionError('');

      // Mark incoming messages as read for this participant.
      const readUpdates = {};
      rows.forEach((message) => {
        if (message.senderUid !== user.uid && !message.readBy?.[user.uid]) {
          readUpdates[`${MESSAGES_PATH}/${message.id}/readBy/${user.uid}`] = true;
        }
      });
      if (Object.keys(readUpdates).length) update(ref(db), readUpdates).catch(() => {});
    }, (error) => {
      authDebug('error', 'Realtime Database: помилка читання повідомлень.', { code: error?.code, message: error?.message });
      setConnectionError(error.code === 'PERMISSION_DENIED'
        ? 'Firebase відхилив доступ. Перевірте правила Realtime Database.'
        : 'Втрачено зв’язок із Firebase. Спробуйте оновити сторінку.');
      setLoading(false);
    });
    return unsubscribe;
  }, [user, nickname]);

  useEffect(() => {
    if (nearBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      setShowLatest(false);
    }
  }, [messages.length]);

  const handleScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    nearBottomRef.current = distance < 140;
    setShowLatest(distance >= 140);
  }, []);

  const signInWithProvider = async (kind) => {
    authDebug('info', 'Користувач натиснув кнопку входу.', { provider: kind });
    setAuthBusy(kind);
    setConnectionError('');
    const provider = kind === 'google' ? new GoogleAuthProvider() : new GithubAuthProvider();
    if (kind === 'google') provider.addScope('email');
    provider.setCustomParameters?.({ prompt: 'select_account' });
    try {
      authDebug('info', 'Починаємо OAuth-авторизацію.', {
        provider: kind,
        flow: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'redirect' : 'popup',
        currentUser: safeUserInfo(auth.currentUser)
      });
      // Popup OAuth can leave Android in-app browsers on a blank Firebase handler tab.
      // Use the full-page redirect flow on phones; keep popup on desktop.
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (isMobile) {
        // Persist OAuth state in first-party local storage before leaving the site.
        // This helps browsers that do not preserve sessionStorage across redirects.
        await setPersistence(auth, browserLocalPersistence);
        authDebug('info', 'Для redirect встановлено browserLocalPersistence.');
        if (auth.currentUser?.isAnonymous) {
          authDebug('info', 'Прив’язуємо провайдера до анонімного профілю через redirect.', { provider: kind });
          await linkWithRedirect(auth.currentUser, provider);
        } else {
          authDebug('info', 'Переходимо до OAuth redirect.', { provider: kind });
          await signInWithRedirect(auth, provider);
        }
        return;
      }
      let credential;
      if (auth.currentUser?.isAnonymous) {
        try {
          credential = await linkWithPopup(auth.currentUser, provider);
        } catch (error) {
          if (error.code === 'auth/email-already-in-use' && kind === 'github') {
            // This GitHub email already belongs to the user's Google account.
            // Sign into that existing account, then attach the GitHub credential.
            const githubCredential = GithubAuthProvider.credentialFromError(error);
            if (!githubCredential) throw error;
            const googleProvider = new GoogleAuthProvider();
            googleProvider.addScope('email');
            googleProvider.setCustomParameters({ prompt: 'select_account' });
            setConnectionError('Ця пошта вже пов’язана з Google. У наступному вікні увійдіть у той самий Google-акаунт, щоб додати до нього GitHub.');
            const googleResult = await signInWithPopup(auth, googleProvider);
            const conflictEmail = error.customData?.email?.toLowerCase();
            if (conflictEmail && googleResult.user.email?.toLowerCase() !== conflictEmail) {
              throw new Error('Ви вибрали інший Google-акаунт. Спробуйте ще раз і виберіть Google з тією самою поштою, що й GitHub.');
            }
            credential = await linkWithCredential(googleResult.user, githubCredential);
            setConnectionError('');
          } else if (error.code === 'auth/credential-already-in-use') {
            credential = await signInWithPopup(auth, provider);
          } else {
            throw error;
          }
        }
      } else if (auth.currentUser && kind === 'github') {
        // The user may already be signed in with Google. In that case GitHub
        // must be linked to this existing Firebase user, not treated as a new login.
        try {
          credential = await signInWithPopup(auth, provider);
        } catch (error) {
          if (error.code === 'auth/account-exists-with-different-credential' ||
              error.code === 'auth/email-already-in-use') {
            const githubCredential = GithubAuthProvider.credentialFromError(error);
            if (!githubCredential) throw error;
            credential = await linkWithCredential(auth.currentUser, githubCredential);
          } else {
            throw error;
          }
        }
      } else {
        credential = await signInWithPopup(auth, provider);
      }
      authDebug('success', 'OAuth-вікно повернуло успішний credential.', {
        provider: kind,
        user: safeUserInfo(credential?.user)
      });
      // Refresh Firebase's user record after OAuth so providerData is current
      // both in this tab and after the next page reload.
      await credential.user.reload();
      await credential.user.getIdToken(true);
      const refreshedUser = auth.currentUser || credential.user;
      const expectedProvider = kind === 'github' ? 'github.com' : 'google.com';
      const providerLinked = (refreshedUser.providerData || [])
        .some((item) => item.providerId === expectedProvider);
      authDebug(providerLinked ? 'success' : 'error', 'Перевірка прив’язки провайдера завершена.', {
        expectedProvider,
        providerLinked,
        user: safeUserInfo(refreshedUser)
      });
      if (!providerLinked) {
        throw new Error(`Firebase завершив вхід, але не прив’язав ${kind === 'github' ? 'GitHub' : 'Google'} до профілю. Перевірте провайдера в Firebase Authentication.`);
      }
      setUser(refreshedUser);
      const savedNickname = localStorage.getItem(USER_KEY)?.trim();
      const chatNickname = savedNickname || getSuggestedNickname(refreshedUser);
      localStorage.setItem(USER_KEY, chatNickname);
      setNickname(chatNickname);
      setDraftName('');
      authDebug('success', 'Вхід через провайдера завершено — одразу відкриваємо чат.', {
        provider: kind,
        nicknameLength: chatNickname.length,
        user: safeUserInfo(refreshedUser)
      });
    } catch (error) {
      authDebug('error', 'OAuth-авторизація завершилася помилкою.', {
        provider: kind,
        code: error?.code || 'unknown',
        message: error?.message,
        customData: error?.customData ? { email: error.customData.email, phoneNumber: error.customData.phoneNumber } : undefined
      });
      const messages = {
        'auth/operation-not-allowed': 'Цей спосіб входу ще не увімкнено у Firebase Authentication.',
        'auth/popup-closed-by-user': 'Вікно входу закрито. Спробуйте ще раз.',
        'auth/account-exists-with-different-credential': 'Ця пошта вже використовується іншим способом входу. Увійдіть ним або зверніться до адміністратора.',
        'auth/unauthorized-domain': 'Домен сайту ще не додано до Firebase Authentication → Authorized domains.'
      };
      setConnectionError(messages[error.code] || `Не вдалося увійти (${error.code || 'unknown'}). ${error.message || 'Перевірте налаштування Firebase і спробуйте ще раз.'}`);
    } finally {
      setAuthBusy('');
    }
  };

  const enterChat = async (event) => {
    event.preventDefault();
    const clean = draftName.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!clean) return;
    authDebug('info', 'Користувач підтвердив нікнейм. Завершуємо вхід до чату.', {
      nicknameLength: clean.length,
      authenticated: Boolean(auth.currentUser),
      user: safeUserInfo(auth.currentUser)
    });
    localStorage.setItem(USER_KEY, clean);
    setNickname(clean);
    authDebug('success', 'Нікнейм збережено локально. Відкриваємо чат.', { nicknameLength: clean.length });
    setDraftName('');
  };

  const sendMessage = async (event) => {
    event?.preventDefault();
    const clean = text.trim();
    if (!clean || !user || sending) return;
    setSending(true);
    setText('');
    try {
      await push(ref(db, MESSAGES_PATH), {
        text: clean.slice(0, 4000),
        senderUid: user.uid,
        nickname,
        createdAt: serverTimestamp(),
        readBy: { [user.uid]: true }
      });
      nearBottomRef.current = true;
      inputRef.current?.focus();
    } catch (error) {
      authDebug('error', 'Не вдалося надіслати повідомлення до Realtime Database.', { code: error?.code, message: error?.message });
      setText(clean);
      setConnectionError('Повідомлення не відправлено. Перевірте правила Firebase та спробуйте ще раз.');
    } finally {
      setSending(false);
    }
  };

  const leaveChat = () => {
    localStorage.removeItem(USER_KEY);
    setNickname('');
    setDraftName(getSuggestedNickname(auth.currentUser));
    setMessages([]);
    setText('');
  };

  if (!nickname) {
    return (
      <main className="welcome-screen">
        <div className="welcome-glow glow-one" />
        <div className="welcome-glow glow-two" />
        <form className="welcome-card" onSubmit={enterChat}>
          <div className="brand-mark"><Sprout size={32} strokeWidth={2.1} /></div>
          <div className="eyebrow">GREEN LAND COMMUNITY</div>
          <h1>Простір для<br /><span>спілкування.</span></h1>
          <p className="welcome-copy">Одна кімната. Усі учасники. Живе спілкування без зайвого.</p>
          <div className="social-login">
            <button type="button" className="social-button google-button" onClick={() => signInWithProvider('google')} disabled={!!authBusy}>
              <GoogleLogo /> <span>{authBusy === 'google' ? 'Підключаємо…' : 'Продовжити з Google'}</span><ChevronRight className="google-arrow" size={18} />
            </button>
            <button type="button" className="social-button github-button" onClick={() => signInWithProvider('github')} disabled={!!authBusy}>
              <span className="github-icon-wrap"><Github size={22} strokeWidth={2.1} /></span>
              <span className="github-button-label">{authBusy === 'github' ? 'Підключаємо…' : 'Продовжити з GitHub'}</span>
              <ChevronRight className="github-arrow" size={18} />
            </button>
          </div>
          <div className="login-divider"><span>або без акаунта</span></div>
          <label className="field-label" htmlFor="nickname">Як вас називати?</label>
          <input
            id="nickname"
            className="nickname-input"
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
            placeholder="Ваш нікнейм"
            maxLength={24}
            autoFocus
          />
          <button className="enter-button" type="submit" disabled={!draftName.trim()}>
            Увійти до чату <ChevronRight size={19} />
          </button>
          {connectionError && <div className="login-error">{connectionError}</div>}
          <div className="privacy-note"><Sparkles size={14} /> Нікнейм буде видно всім учасникам</div>
        </form>
        <div className="welcome-footer">GREEN LAND <span>·</span> спільнота</div>
      </main>
    );
  }

  return (
    <main className="chat-app">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark small"><Sprout size={23} strokeWidth={2.1} /></div>
          <div><strong>green land</strong><span>community chat</span></div>
        </div>
        <div className="sidebar-section-label">ПОВІДОМЛЕННЯ</div>
        <div className="room-card active">
          <div className="room-icon"><MessagesSquare size={21} /></div>
          <div className="room-copy"><strong>Загальний чат</strong><span>Усі учасники спільноти</span></div>
          <span className="room-dot" />
        </div>
        <div className="sidebar-bottom">
          <div className="online-indicator"><span /> Спільна кімната</div>
          <div className="profile-row">
            <div className="profile-initial">{nickname.slice(0, 1).toUpperCase()}</div>
            <div className="profile-info"><strong>{nickname}</strong><span title={user?.email || getAuthProviderLabel(user)}>{getAuthProviderLabel(user)}</span></div>
            <button className="logout-button" onClick={leaveChat} title="Змінити нікнейм"><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <section className="chat-panel">
        <header className="chat-header">
          <div className="header-room-icon"><MessagesSquare size={21} /></div>
          <div className="header-info">
            <h2>Загальний чат</h2>
            <span><i className="live-dot" /> Усі спілкуються тут</span>
          </div>
          <div className="header-right">
            <div className="secure-label"><BadgeCheck size={15} /> Спільний простір</div>
            <div className="header-divider" />
            <div className="member-count"><UsersRound size={17} /> {new Set(messages.map(m => m.senderUid)).size || 1}</div>
          </div>
        </header>

        <div className="message-area" ref={listRef} onScroll={handleScroll}>
          <div className="history-note"><span /> ІСТОРІЯ ПОВІДОМЛЕНЬ <span /></div>
          {loading && <div className="loading-state"><div className="loader" /> Завантажуємо історію…</div>}
          {!loading && messages.length === 0 && (
            <div className="empty-state">
              <div className="empty-icon"><Leaf size={29} /></div>
              <h3>Почніть розмову</h3>
              <p>Тут поки тихо. Напишіть перше повідомлення — і воно з’явиться у всіх.</p>
            </div>
          )}
          {messages.map((message, index) => {
            const own = message.senderUid === user?.uid;
            const previous = messages[index - 1];
            const showDate = !previous || formatDay(previous.createdAt) !== formatDay(message.createdAt);
            const readCount = Object.keys(message.readBy || {}).filter(id => id !== message.senderUid).length;
            return (
              <div key={message.id}>
                {showDate && <div className="date-divider"><span>{formatDay(message.createdAt)}</span></div>}
                <article className={`message-row ${own ? 'own' : ''}`}>
                  {!own && <div className="message-initial">{(message.nickname || '?').slice(0, 1).toUpperCase()}</div>}
                  <div className="message-content">
                    {!own && <div className="sender-name">{message.nickname || 'Учасник'}</div>}
                    <div className="bubble">
                      <div className="message-text">{message.text}</div>
                      <div className="message-meta">
                        <time>{formatTime(message.createdAt)}</time>
                        {own && <span className={readCount ? 'read-status is-read' : 'read-status'} title={readCount ? `Прочитано учасниками: ${readCount}` : 'Ще не прочитано іншими учасниками'}>
                          {readCount ? <CheckCheck size={15} /> : <Check size={15} />}
                          {readCount > 0 && <small>{readCount}</small>}
                        </span>}
                      </div>
                    </div>
                    {own && readCount > 0 && <div className="read-caption">Прочитано: {readCount}</div>}
                  </div>
                </article>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {showLatest && <button className="latest-button" onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })}><ArrowDownToLine size={17} /> Нові повідомлення</button>}

        {connectionError && <div className="connection-error"><WifiOff size={15} /> {connectionError}</div>}

        <form className="composer-wrap" onSubmit={sendMessage}>
          <div className="composer">
            <button type="button" className="composer-icon" title="Емодзі (скоро)" onClick={() => setText(value => value + '🙂')}><SmilePlus size={21} /></button>
            <input
              ref={inputRef}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Написати повідомлення…"
              maxLength={4000}
              aria-label="Текст повідомлення"
            />
            <span className="composer-hint">Enter ↵</span>
            <button type="submit" className="send-button" disabled={!text.trim() || sending} aria-label="Надіслати повідомлення">
              <SendHorizontal size={18} />
            </button>
          </div>
          <div className="composer-foot"><span>Повідомлення побачать усі учасники</span><span>До 4000 символів</span></div>
        </form>
      </section>
    </main>
  );
}

export default App;