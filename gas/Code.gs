/**
 * No More Debts — Google Apps Script Backend
 * Handles:
 *  1. Telegram Bot Webhook (?route=tg&secret=...)
 *     - /start, /web (one-time 6-digit login code + magic link), /balance, /help
 *     - Quick expense & deposit commands in chat ("+1200 ВкусВилл", "залог 5000")
 *     - Always exits with bare `return;` so Telegram never hits GAS 302 redirect loops.
 *  2. Mini App & Web API (?route=api, POST text/plain;charset=utf-8)
 *     - auth_telegram: verifies Telegram WebApp initData HMAC-SHA256 -> mints Firebase Custom Token + live avatars
 *     - auth_code: verifies 6-digit /web code -> mints Firebase Custom Token + live avatars
 *     - get_avatars: verifies caller -> returns cached Telegram profile photos for both members
 *     - notify: verifies caller -> sends Telegram notification to partner
 *     - receipt_lookup: proxies FNS QR payload to proverkacheka.com (avoids CORS & hides token)
 *     - save_receipt_token: stores proverkacheka.com token in private Script Properties
 *
 * Configure Script Properties before deploying (NEVER commit real secrets to Git):
 *   BOT_TOKEN, WEBHOOK_SECRET, APP_URL, ZHENYA_TG_ID, ALISA_TG_ID,
 *   FIREBASE_PROJECT_ID, FIREBASE_API_KEY, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY,
 *   PROVERKACHEKA_TOKEN (optional)
 */

function doGet(e) {
  return jsonResponse({
    ok: true,
    service: 'no-more-debts-backend',
    ts: new Date().toISOString(),
  });
}

function doPost(e) {
  var route = (e && e.parameter && e.parameter.route) || 'api';

  // --- Branch 1: Telegram Webhook (MUST NOT return ContentService to avoid 302 loop!) ---
  if (route === 'tg') {
    try {
      var props = PropertiesService.getScriptProperties();
      var expectedSecret = props.getProperty('WEBHOOK_SECRET');
      if (!expectedSecret || e.parameter.secret !== expectedSecret) {
        return;
      }
      if (!e.postData || !e.postData.contents) {
        return;
      }
      var update = JSON.parse(e.postData.contents);
      handleTelegramUpdate_(update, props);
    } catch (err) {
      console.error('TG webhook error:', err);
    }
    return;
  }

  // --- Branch 2: Web / Mini App JSON API ---
  try {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var body = JSON.parse(raw);
    var props = PropertiesService.getScriptProperties();
    var action = body.action || '';

    if (action === 'auth_telegram') {
      return jsonResponse(handleAuthTelegram_(body, props));
    }
    if (action === 'auth_code') {
      return jsonResponse(handleAuthCode_(body, props));
    }
    if (action === 'get_avatars') {
      return jsonResponse(handleGetAvatars_(body, props));
    }
    if (action === 'notify') {
      return jsonResponse(handleNotify_(body, props));
    }
    if (action === 'receipt_lookup') {
      return jsonResponse(handleReceiptLookup_(body, props));
    }
    if (action === 'save_receipt_token') {
      return jsonResponse(handleSaveReceiptToken_(body, props));
    }

    return jsonResponse({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

// ============================================================================
// Member resolution
// ============================================================================

function resolveMemberByTgId_(tgId, props) {
  var idStr = String(tgId || '');
  if (idStr && idStr === String(props.getProperty('ZHENYA_TG_ID') || '')) return 'zhenya';
  if (idStr && idStr === String(props.getProperty('ALISA_TG_ID') || '')) return 'alisa';
  return null;
}

function getPartnerMember_(member) {
  return member === 'zhenya' ? 'alisa' : 'zhenya';
}

function getMemberName_(member) {
  return member === 'zhenya' ? 'Женя' : 'Алиса';
}

function getMemberChatId_(member, props) {
  var stored = props.getProperty('CHAT_ID_' + member.toUpperCase());
  if (stored) return stored;
  return member === 'zhenya'
    ? props.getProperty('ZHENYA_TG_ID')
    : props.getProperty('ALISA_TG_ID');
}

// ============================================================================
// Telegram Webhook Handler & Chat Expense Architecture
// ============================================================================

function handleTelegramUpdate_(update, props) {
  var msg = update.message;
  if (!msg || !msg.from) return;

  var member = resolveMemberByTgId_(msg.from.id, props);
  var chatId = String(msg.chat.id);
  var appUrl = props.getProperty('APP_URL') || 'https://ratnejal.github.io/no-more-debts/';

  if (!member) {
    sendTgMessage_(props, chatId, 'Это приватный бот No More Debts. Доступ открыт только участникам пары.');
    return;
  }

  // Persist private chat ID for notifications
  props.setProperty('CHAT_ID_' + member.toUpperCase(), chatId);

  var text = String(msg.text || '').trim();
  if (!text) return;

  if (text.indexOf('/start') === 0) {
    var greeting =
      'Привет, ' +
      getMemberName_(member) +
      '!\n\nУведомления о новых долгах, переводах и чеках теперь подключены.\n\n' +
      '• Нажми кнопку ниже, чтобы открыть приложение прямо в Telegram.\n' +
      '• Напиши /web — чтобы получить одноразовый код для входа с браузера.\n' +
      '• Или просто напиши сюда трату в формате: +1200 продукты (запишется 50/50 автоматически).';
    sendTgMessage_(props, chatId, greeting, {
      inline_keyboard: [[{ text: 'Открыть No More Debts', web_app: { url: appUrl } }]],
    });
    return;
  }

  if (text.indexOf('/web') === 0) {
    var code = String(Math.floor(100000 + Math.random() * 900000));
    var cache = CacheService.getScriptCache();
    cache.put('webcode_' + code, JSON.stringify({ member: member, tgId: String(msg.from.id) }), 300);
    var magicUrl = appUrl + (appUrl.indexOf('?') >= 0 ? '&' : '?') + 'code=' + code;
    sendTgMessage_(
      props,
      chatId,
      'Код для входа в браузере (действует 5 минут):\n\n<code>' +
        code +
        '</code>\n\nИли просто перейди по ссылке:\n' +
        magicUrl,
      null,
      'HTML'
    );
    return;
  }

  if (text.indexOf('/help') === 0) {
    sendTgMessage_(
      props,
      chatId,
      'Команды No More Debts:\n' +
        '• /start — открыть Mini App\n' +
        '• /web — код для входа с компьютера/браузера\n' +
        '• /balance — ссылка и быстрая проверка баланса\n\n' +
        'Быстрый ввод прямо в чат:\n' +
        '• <code>+1400 ВкусВилл</code> — запишет 50/50 (700 ₽ на партнёра)\n' +
        '• <code>долг 500 кофе</code> — запишет точную сумму 500 ₽ на партнёра\n' +
        '• <code>залог 5000</code> — отметит взнос по залогу',
      {
        inline_keyboard: [[{ text: 'Открыть приложение', web_app: { url: appUrl } }]],
      },
      'HTML'
    );
    return;
  }

  if (text.indexOf('/balance') === 0) {
    sendTgMessage_(
      props,
      chatId,
      'Открой No More Debts — там показан актуальный взаиморасчёт, прогресс залога и все месяцы:',
      {
        inline_keyboard: [[{ text: 'Посмотреть взаиморасчёт', web_app: { url: appUrl } }]],
      }
    );
    return;
  }

  // Natural chat expense parser (ready for quick daily logging in Telegram chat)
  var parsed = parseChatCommand_(text, member);
  if (parsed) {
    try {
      createFirestoreEntry_(props, parsed);
      var partner = getPartnerMember_(member);
      var partnerChatId = getMemberChatId_(partner, props);
      sendTgMessage_(
        props,
        chatId,
        'Записала: <b>' +
          escapeHtml_(parsed.title) +
          '</b> — ' +
          formatRub_(parsed.amount) +
          ' ₽' +
          (parsed.splitMode === 'half' ? ' (50% от ' + formatRub_(parsed.totalCheckAmount) + ' ₽)' : ''),
        {
          inline_keyboard: [[{ text: 'Открыть No More Debts', web_app: { url: appUrl } }]],
        },
        'HTML'
      );
      if (partnerChatId) {
        sendTgMessage_(
          props,
          partnerChatId,
          getMemberName_(member) +
            ' добавил(а) из чата:\n<b>' +
            escapeHtml_(parsed.title) +
            '</b> — ' +
            formatRub_(parsed.amount) +
            ' ₽',
          {
            inline_keyboard: [[{ text: 'Открыть No More Debts', web_app: { url: appUrl } }]],
          },
          'HTML'
        );
      }
    } catch (e) {
      sendTgMessage_(props, chatId, 'Не удалось сохранить в базу: ' + String(e.message || e));
    }
    return;
  }

  sendTgMessage_(
    props,
    chatId,
    'Не поняла команду. Напиши /help или открой приложение кнопкой ниже:',
    {
      inline_keyboard: [[{ text: 'Открыть No More Debts', web_app: { url: appUrl } }]],
    }
  );
}

function parseChatCommand_(text, member) {
  var partner = getPartnerMember_(member);
  var nowIso = new Date().toISOString();

  // Pattern 1: "+1400 ВкусВилл" -> split 50/50, partner owes member half
  var mHalf = text.match(/^\+\s*([0-9]+(?:[.,][0-9]{1,2})?)\s+(.+)$/i);
  if (mHalf) {
    var total = parseFloat(mHalf[1].replace(',', '.'));
    if (total > 0) {
      var share = Math.round((total / 2) * 100) / 100;
      return {
        type: 'debt',
        title: mHalf[2].trim().slice(0, 120),
        fromUser: partner,
        toUser: member,
        amount: share,
        totalCheckAmount: Math.round(total * 100) / 100,
        splitMode: 'half',
        settled: false,
        monthKey: nowIso.slice(0, 7),
        receiptSummary: '',
        receiptItems: [],
        createdBy: member,
        createdAt: nowIso,
        note: 'Добавлено через Telegram-бота',
      };
    }
  }

  // Pattern 2: "долг 500 кофе" -> exact debt owed by partner to member
  var mManual = text.match(/^долг\s+([0-9]+(?:[.,][0-9]{1,2})?)\s+(.+)$/i);
  if (mManual) {
    var exact = parseFloat(mManual[1].replace(',', '.'));
    if (exact > 0) {
      return {
        type: 'debt',
        title: mManual[2].trim().slice(0, 120),
        fromUser: partner,
        toUser: member,
        amount: Math.round(exact * 100) / 100,
        totalCheckAmount: 0,
        splitMode: 'manual',
        settled: false,
        monthKey: nowIso.slice(0, 7),
        receiptSummary: '',
        receiptItems: [],
        createdBy: member,
        createdAt: nowIso,
        note: 'Добавлено через Telegram-бота',
      };
    }
  }

  // Pattern 3: "залог 5000" -> deposit installment by Zhenya to Alisa
  var mDep = text.match(/^залог\s+([0-9]+(?:[.,][0-9]{1,2})?)$/i);
  if (mDep) {
    var depSum = parseFloat(mDep[1].replace(',', '.'));
    if (depSum > 0) {
      return {
        type: 'deposit_payment',
        title: 'Взнос по залогу',
        fromUser: 'zhenya',
        toUser: 'alisa',
        amount: Math.round(depSum * 100) / 100,
        totalCheckAmount: 0,
        splitMode: 'deposit',
        settled: true,
        monthKey: nowIso.slice(0, 7),
        receiptSummary: '',
        receiptItems: [],
        createdBy: member,
        createdAt: nowIso,
        note: 'Добавлено через Telegram-бота',
      };
    }
  }

  return null;
}

// ============================================================================
// Auth Handlers (Telegram Mini App initData + Web One-Time Code)
// ============================================================================

function handleAuthTelegram_(body, props) {
  var initData = String(body.initData || '');
  if (!initData) return { ok: false, error: 'Missing initData' };

  var verified = verifyTelegramInitData_(initData, props.getProperty('BOT_TOKEN'));
  if (!verified.ok) return { ok: false, error: verified.error };

  var member = resolveMemberByTgId_(verified.user.id, props);
  if (!member) {
    return { ok: false, error: 'Доступ открыт только для Жени и Алисы' };
  }

  props.setProperty('CHAT_ID_' + member.toUpperCase(), String(verified.user.id));

  var customToken = createFirebaseCustomToken_(props, 'member_' + member, {
    couple: true,
    member: member,
  });

  return {
    ok: true,
    member: member,
    customToken: customToken,
    hasReceiptToken: Boolean(props.getProperty('PROVERKACHEKA_TOKEN')),
    avatars: getCoupleAvatars_(props, false),
  };
}

function handleAuthCode_(body, props) {
  var code = String(body.code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: 'Введите 6-значный код из бота /web' };
  }

  var cache = CacheService.getScriptCache();
  var raw = cache.get('webcode_' + code);
  if (!raw) {
    return { ok: false, error: 'Код не найден или истёк. Запросите новый через /web в боте.' };
  }
  cache.remove('webcode_' + code);

  var parsed = JSON.parse(raw);
  var member = parsed.member;
  var customToken = createFirebaseCustomToken_(props, 'member_' + member, {
    couple: true,
    member: member,
  });

  return {
    ok: true,
    member: member,
    customToken: customToken,
    hasReceiptToken: Boolean(props.getProperty('PROVERKACHEKA_TOKEN')),
    avatars: getCoupleAvatars_(props, false),
  };
}

function handleGetAvatars_(body, props) {
  var caller = verifyCaller_(body, props);
  if (!caller) return { ok: false, error: 'Unauthorized' };
  return {
    ok: true,
    avatars: getCoupleAvatars_(props, Boolean(body.forceRefresh)),
  };
}

function getCoupleAvatars_(props, forceRefresh) {
  return {
    zhenya: getTelegramAvatarDataUri_(props.getProperty('ZHENYA_TG_ID'), 'zhenya', props, forceRefresh),
    alisa: getTelegramAvatarDataUri_(props.getProperty('ALISA_TG_ID'), 'alisa', props, forceRefresh),
  };
}

function getTelegramAvatarDataUri_(tgId, memberKey, props, forceRefresh) {
  if (!tgId) return '';
  var cacheKey = 'tg_avatar_v1_' + memberKey;
  var cache = CacheService.getScriptCache();
  if (!forceRefresh) {
    var cached = cache.get(cacheKey);
    if (cached !== null) {
      return cached === 'NONE' ? '' : cached;
    }
  }
  try {
    var botToken = props.getProperty('BOT_TOKEN');
    if (!botToken) return '';
    var photosResp = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' +
        botToken +
        '/getUserProfilePhotos?user_id=' +
        encodeURIComponent(String(tgId)) +
        '&limit=1',
      { muteHttpExceptions: true }
    );
    if (photosResp.getResponseCode() !== 200) return '';
    var photosJson = JSON.parse(photosResp.getContentText());
    if (!photosJson.ok || !photosJson.result || !photosJson.result.photos || !photosJson.result.photos.length) {
      cache.put(cacheKey, 'NONE', 1800);
      return '';
    }
    var sizes = photosJson.result.photos[0];
    if (!sizes || !sizes.length) {
      cache.put(cacheKey, 'NONE', 1800);
      return '';
    }
    // Prefer ~160-320px thumbnail (index 1 if available, else index 0) to stay tiny & crisp
    var chosen = sizes.length > 1 ? sizes[1] : sizes[0];
    var fileResp = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' +
        botToken +
        '/getFile?file_id=' +
        encodeURIComponent(chosen.file_id),
      { muteHttpExceptions: true }
    );
    if (fileResp.getResponseCode() !== 200) return '';
    var fileJson = JSON.parse(fileResp.getContentText());
    if (!fileJson.ok || !fileJson.result || !fileJson.result.file_path) return '';

    var imgResp = UrlFetchApp.fetch(
      'https://api.telegram.org/file/bot' + botToken + '/' + fileJson.result.file_path,
      { muteHttpExceptions: true }
    );
    if (imgResp.getResponseCode() !== 200) return '';
    var bytes = imgResp.getContent();
    // Guard CacheService 100KB limit
    if (bytes.length > 68000 && sizes.length > 1) {
      var smallResp = UrlFetchApp.fetch(
        'https://api.telegram.org/bot' +
          botToken +
          '/getFile?file_id=' +
          encodeURIComponent(sizes[0].file_id),
        { muteHttpExceptions: true }
      );
      var smallJson = JSON.parse(smallResp.getContentText());
      if (smallJson.ok && smallJson.result && smallJson.result.file_path) {
        var smallImg = UrlFetchApp.fetch(
          'https://api.telegram.org/file/bot' + botToken + '/' + smallJson.result.file_path,
          { muteHttpExceptions: true }
        );
        if (smallImg.getResponseCode() === 200) {
          bytes = smallImg.getContent();
        }
      }
    }
    var dataUri = 'data:image/jpeg;base64,' + Utilities.base64Encode(bytes);
    if (dataUri.length < 95000) {
      cache.put(cacheKey, dataUri, 21600); // 6 hours
    }
    return dataUri;
  } catch (err) {
    console.error('Avatar fetch error for ' + memberKey + ':', err);
    return '';
  }
}

function verifyCaller_(body, props) {
  if (body.initData) {
    var v = verifyTelegramInitData_(String(body.initData), props.getProperty('BOT_TOKEN'));
    if (v.ok) {
      var m = resolveMemberByTgId_(v.user.id, props);
      if (m) return m;
    }
  }
  if (body.idToken) {
    var apiKey = props.getProperty('FIREBASE_API_KEY');
    var resp = UrlFetchApp.fetch(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey),
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ idToken: String(body.idToken) }),
        muteHttpExceptions: true,
      }
    );
    if (resp.getResponseCode() === 200) {
      var data = JSON.parse(resp.getContentText());
      var uid = data.users && data.users[0] && data.users[0].localId;
      if (uid === 'member_zhenya') return 'zhenya';
      if (uid === 'member_alisa') return 'alisa';
    }
  }
  return null;
}

function handleNotify_(body, props) {
  var caller = verifyCaller_(body, props);
  if (!caller) return { ok: false, error: 'Unauthorized' };

  var targetMember = body.targetMember === 'zhenya' || body.targetMember === 'alisa'
    ? body.targetMember
    : getPartnerMember_(caller);
  var targetChatId = getMemberChatId_(targetMember, props);
  if (!targetChatId) {
    return { ok: false, error: 'Партнёр ещё не нажал /start в боте' };
  }

  var text = String(body.message || '').slice(0, 1000);
  if (!text) return { ok: false, error: 'Empty message' };

  var appUrl = props.getProperty('APP_URL') || 'https://ratnejal.github.io/no-more-debts/';
  var sent = sendTgMessage_(
    props,
    targetChatId,
    text,
    {
      inline_keyboard: [[{ text: 'Открыть No More Debts', web_app: { url: appUrl } }]],
    },
    'HTML'
  );
  return { ok: sent.ok, detail: sent.description || '' };
}

function handleReceiptLookup_(body, props) {
  var caller = verifyCaller_(body, props);
  if (!caller) return { ok: false, error: 'Unauthorized' };

  var token = String(body.token || props.getProperty('PROVERKACHEKA_TOKEN') || '').trim();
  if (!token) {
    return { ok: false, error: 'NO_TOKEN', message: 'Токен proverkacheka.com не задан' };
  }

  var qrraw = String(body.qrraw || '').trim();
  if (!qrraw) return { ok: false, error: 'Missing qrraw' };

  var resp = UrlFetchApp.fetch('https://proverkacheka.com/api/v1/check/get', {
    method: 'post',
    payload: {
      token: token,
      qrraw: qrraw,
    },
    muteHttpExceptions: true,
  });

  var code = resp.getResponseCode();
  var text = resp.getContentText();
  if (code !== 200) {
    return { ok: false, error: 'HTTP_' + code, message: 'Сервис чеков временно недоступен' };
  }

  var json = JSON.parse(text);
  if (json.code !== 1 || !json.data || !json.data.json) {
    return {
      ok: false,
      error: 'NOT_FOUND',
      message: 'Чек ещё не появился в ФНС или лимит токена исчерпан',
    };
  }

  var receipt = json.data.json;
  var items = (receipt.items || []).map(function (it) {
    var sumRub = Math.round(Number(it.sum || 0)) / 100;
    var priceRub = Math.round(Number(it.price || 0)) / 100;
    return {
      name: String(it.name || 'Товар').slice(0, 120),
      qty: Number(it.quantity || 1),
      price: priceRub,
      sum: sumRub,
      shared: true,
    };
  });

  return {
    ok: true,
    store: String(receipt.user || receipt.retailPlace || 'Магазин').slice(0, 100),
    dateTime: String(receipt.dateTime || ''),
    totalRub: Math.round(Number(receipt.totalSum || 0)) / 100,
    items: items,
  };
}

function handleSaveReceiptToken_(body, props) {
  var caller = verifyCaller_(body, props);
  if (!caller) return { ok: false, error: 'Unauthorized' };
  var token = String(body.token || '').trim();
  if (token) {
    props.setProperty('PROVERKACHEKA_TOKEN', token);
  } else {
    props.deleteProperty('PROVERKACHEKA_TOKEN');
  }
  return { ok: true, hasReceiptToken: Boolean(token) };
}

// ============================================================================
// Crypto: Telegram initData HMAC-SHA256 & Firebase RS256 Custom Tokens
// ============================================================================

function verifyTelegramInitData_(initData, botToken) {
  if (!botToken) return { ok: false, error: 'BOT_TOKEN not configured' };

  var pairs = initData.split('&');
  var map = {};
  var hash = '';
  for (var i = 0; i < pairs.length; i++) {
    var idx = pairs[i].indexOf('=');
    if (idx === -1) continue;
    var k = decodeURIComponent(pairs[i].slice(0, idx));
    var v = decodeURIComponent(pairs[i].slice(idx + 1).replace(/\+/g, ' '));
    if (k === 'hash') {
      hash = v;
    } else {
      map[k] = v;
    }
  }
  if (!hash) return { ok: false, error: 'Missing hash' };

  var authDate = Number(map.auth_date || 0);
  var nowSec = Math.floor(Date.now() / 1000);
  if (!authDate || Math.abs(nowSec - authDate) > 86400) {
    return { ok: false, error: 'Session expired' };
  }

  var keys = Object.keys(map).sort();
  var lines = [];
  for (var j = 0; j < keys.length; j++) {
    lines.push(keys[j] + '=' + map[keys[j]]);
  }
  var dataCheckString = lines.join('\n');

  // Telegram spec: secret_key = HMAC_SHA256(key="WebAppData", message=botToken)
  var secretKeyBytes = Utilities.computeHmacSha256Signature(
    Utilities.newBlob(botToken).getBytes(),
    Utilities.newBlob('WebAppData').getBytes()
  );
  var computedBytes = Utilities.computeHmacSha256Signature(
    Utilities.newBlob(dataCheckString).getBytes(),
    secretKeyBytes
  );
  var computedHex = bytesToHex_(computedBytes);

  if (computedHex !== hash.toLowerCase()) {
    return { ok: false, error: 'Invalid Telegram signature' };
  }

  var user = map.user ? JSON.parse(map.user) : null;
  if (!user || !user.id) return { ok: false, error: 'Missing user in initData' };
  return { ok: true, user: user };
}

function createFirebaseCustomToken_(props, uid, claims) {
  var clientEmail = props.getProperty('FIREBASE_CLIENT_EMAIL');
  var privateKey = String(props.getProperty('FIREBASE_PRIVATE_KEY') || '').replace(/\\n/g, '\n');
  var now = Math.floor(Date.now() / 1000);

  var header = { alg: 'RS256', typ: 'JWT' };
  var payload = {
    iss: clientEmail,
    sub: clientEmail,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now,
    exp: now + 3600,
    uid: uid,
    claims: claims,
  };

  var signingInput = base64UrlJson_(header) + '.' + base64UrlJson_(payload);
  var sigBytes = Utilities.computeRsaSha256Signature(signingInput, privateKey);
  var sig = Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');
  return signingInput + '.' + sig;
}

function getGoogleAccessToken_(props) {
  var clientEmail = props.getProperty('FIREBASE_CLIENT_EMAIL');
  var privateKey = String(props.getProperty('FIREBASE_PRIVATE_KEY') || '').replace(/\\n/g, '\n');
  var now = Math.floor(Date.now() / 1000);

  var header = { alg: 'RS256', typ: 'JWT' };
  var payload = {
    iss: clientEmail,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };

  var signingInput = base64UrlJson_(header) + '.' + base64UrlJson_(payload);
  var sigBytes = Utilities.computeRsaSha256Signature(signingInput, privateKey);
  var assertion = signingInput + '.' + Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');

  var resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: assertion,
    },
    muteHttpExceptions: true,
  });
  var data = JSON.parse(resp.getContentText());
  return data.access_token;
}

function createFirestoreEntry_(props, entry) {
  var projectId = props.getProperty('FIREBASE_PROJECT_ID');
  var token = getGoogleAccessToken_(props);
  var url =
    'https://firestore.googleapis.com/v1/projects/' +
    encodeURIComponent(projectId) +
    '/databases/(default)/documents/households/main/entries';

  var fields = {
    type: { stringValue: entry.type },
    title: { stringValue: entry.title },
    fromUser: { stringValue: entry.fromUser },
    toUser: { stringValue: entry.toUser },
    amount: { doubleValue: entry.amount },
    totalCheckAmount: { doubleValue: entry.totalCheckAmount },
    splitMode: { stringValue: entry.splitMode },
    settled: { booleanValue: entry.settled },
    monthKey: { stringValue: entry.monthKey },
    receiptSummary: { stringValue: entry.receiptSummary },
    receiptItems: { arrayValue: { values: [] } },
    createdBy: { stringValue: entry.createdBy },
    createdAt: { stringValue: entry.createdAt },
    note: { stringValue: entry.note },
  };

  var resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ fields: fields }),
    muteHttpExceptions: true,
  });
  if (resp.getResponseCode() >= 300) {
    throw new Error('Firestore error: ' + resp.getContentText());
  }
}

// ============================================================================
// Utilities
// ============================================================================

function sendTgMessage_(props, chatId, text, replyMarkup, parseMode) {
  var botToken = props.getProperty('BOT_TOKEN');
  var payload = {
    chat_id: chatId,
    text: text,
  };
  if (parseMode) payload.parse_mode = parseMode;
  if (replyMarkup) payload.reply_markup = replyMarkup;

  var resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + botToken + '/sendMessage', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  return JSON.parse(resp.getContentText());
}

function base64UrlJson_(obj) {
  return Utilities.base64EncodeWebSafe(
    Utilities.newBlob(JSON.stringify(obj)).getBytes()
  ).replace(/=+$/, '');
}

function bytesToHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function escapeHtml_(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatRub_(n) {
  var val = Math.round(Number(n || 0) * 100) / 100;
  var fixed = val % 1 === 0 ? String(val) : val.toFixed(2).replace('.', ',');
  return fixed.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
