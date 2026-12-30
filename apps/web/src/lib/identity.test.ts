import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_SPOKEN_NAME,
  CREATOR_NAME,
  DEFAULT_GREETING_BOUNDARIES,
  detectResponseLanguage,
  getGreeting,
  getGreetingPeriod,
  getIdentityResponse,
  getKolkataHour,
  GREETING_TIME_ZONE,
  GREETINGS,
  IDENTITY_RESPONSES,
  IDENTITY_RESPONSES_BY_LANGUAGE,
  GREETING_RESPONSES_BY_LANGUAGE,
  BASIC_QUESTION_RESPONSES,
  OWNER_NAME,
  normalizeQuestion,
  PRODUCT_NAME,
} from './identity';

/** UTC instants corresponding to selected Asia/Kolkata local times (+05:30). */
function kolkataInstant(hour: number, minute = 0): Date {
  const local = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
  return new Date(`2026-06-15T${local}:00+05:30`);
}

describe('product identity constants', () => {
  it('uses the mandated product and spoken assistant names', () => {
    expect(PRODUCT_NAME).toBe('AI-brdr');
    expect(ASSISTANT_SPOKEN_NAME).toBe('AI Brother');
    expect(CREATOR_NAME).toBe('Sachin Kumar Ratour ji');
    expect(GREETING_TIME_ZONE).toBe('Asia/Kolkata');
  });

  it('uses the exact required identity responses', () => {
    expect(IDENTITY_RESPONSES.name).toBe('Mera naam AI Brother hai.');
    expect(IDENTITY_RESPONSES.creator).toBe('Mujhe Sachin Kumar Ratour ji ne banaya hai.');
    expect(IDENTITY_RESPONSES.identity).toBe(
      'Main AI Brother hoon. Mujhe Sachin Kumar Ratour ji ne banaya hai. Main inka personal AI assistant hoon.',
    );
  });

  it('never uses raw brdr spelling in identity responses', () => {
    for (const response of Object.values(IDENTITY_RESPONSES)) {
      expect(response).not.toMatch(/\bAI[- ]brdr\b|\bbrdr\b/i);
    }
  });
});

describe('greeting system', () => {
  it('converts UTC instants to the Asia/Kolkata hour', () => {
    expect(getKolkataHour(new Date('2026-06-15T18:30:00.000Z'))).toBe(0);
    expect(getKolkataHour(new Date('2026-06-15T00:00:00.000Z'))).toBe(5);
  });

  it('maps every hour of the day to the expected period', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const expected =
        hour >= 21 || hour < 5
          ? 'night'
          : hour >= 17
            ? 'evening'
            : hour >= 12
              ? 'afternoon'
              : 'morning';
      expect(getGreetingPeriod(hour, DEFAULT_GREETING_BOUNDARIES)).toBe(expected);
    }
  });

  it('returns each exact greeting at boundary and interior times', () => {
    expect(getGreeting(kolkataInstant(5))).toBe('Good morning Sachin Kumar Ratour ji.');
    expect(getGreeting(kolkataInstant(11, 59))).toBe('Good morning Sachin Kumar Ratour ji.');
    expect(getGreeting(kolkataInstant(12))).toBe('Good afternoon Sachin Kumar Ratour ji.');
    expect(getGreeting(kolkataInstant(16, 59))).toBe('Good afternoon Sachin Kumar Ratour ji.');
    expect(getGreeting(kolkataInstant(17))).toBe('Good evening Sachin Kumar Ratour ji.');
    expect(getGreeting(kolkataInstant(20, 59))).toBe('Good evening Sachin Kumar Ratour ji.');
    expect(getGreeting(kolkataInstant(21))).toBe('Good night Sachin Kumar Ratour ji.');
    expect(getGreeting(kolkataInstant(4, 59))).toBe('Good night Sachin Kumar Ratour ji.');
  });

  it('uses all four distinct greeting strings', () => {
    expect(new Set(Object.values(GREETINGS)).size).toBe(4);
  });

  it('supports configurable boundaries', () => {
    const custom = { morningStart: 6, afternoonStart: 13, eveningStart: 18, nightStart: 22 };
    expect(getGreeting(kolkataInstant(5, 30), custom)).toBe(GREETINGS.night);
    expect(getGreeting(kolkataInstant(6, 0), custom)).toBe(GREETINGS.morning);
    expect(getGreeting(kolkataInstant(17, 30), custom)).toBe(GREETINGS.afternoon);
    expect(getGreeting(kolkataInstant(22, 0), custom)).toBe(GREETINGS.night);
  });
});

describe('identity question responses', () => {
  it('normalizes punctuation, casing and Devanagari forms', () => {
    expect(normalizeQuestion('  WHAT IS YOUR NAME?!  ')).toBe('what is your name');
    expect(normalizeQuestion('तुम्हारा नाम क्या है?')).toBe('तुम्हारा नाम क्या है');
  });

  it.each([
    ['What is your name?', 'english'],
    ['what is your name', 'english'],
    ['YOUR NAME?', 'english'],
    ['Tell me your name', 'english'],
    ['Naam kya hai?', 'hinglish'],
    ['Naam batao', 'hinglish'],
    ['अपना नाम बताओ।', 'hindi'],
    ['apna naam batao', 'hinglish'],
    ['aapka naam kya hai', 'hinglish'],
    ['तुम्हारा नाम क्या है?', 'hindi'],
    ['आपका नाम क्या है?', 'hindi'],
    [' tumhara naam kya hai !! ', 'hinglish'],
  ] as const)('answers the name question in the detected language: %s', (question, language) => {
    expect(detectResponseLanguage(question)).toBe(language);
    expect(getIdentityResponse(question)).toBe(IDENTITY_RESPONSES_BY_LANGUAGE[language].name);
  });

  it.each([
    ['Who is your creator?', 'english'],
    ['Who created AI Brother?', 'english'],
    ['Who created AI brdr?', 'english'],
  ] as const)('answers the creator question in the detected language: %s', (question, language) => {
    expect(detectResponseLanguage(question)).toBe(language);
    expect(getIdentityResponse(question)).toBe(IDENTITY_RESPONSES_BY_LANGUAGE[language].creator);
  });

  it.each([
    ['Who are you?', 'english'],
    ['who are you', 'english'],
    ['Kaun ho tum?', 'hinglish'],
    ['तुम कौन हो?', 'hindi'],
    ['आप कौन हैं?', 'hindi'],
    ['Introduce yourself', 'english'],
    ['apne bare me batao', 'hinglish'],
    ['अपने बारे में बताओ', 'hindi'],
    ['AI Brother kaun hai?', 'hinglish'],
    ['AI brdr kaun hai?', 'hinglish'],
  ] as const)('answers the identity question in the detected language: %s', (question, language) => {
    expect(detectResponseLanguage(question)).toBe(language);
    expect(getIdentityResponse(question)).toBe(IDENTITY_RESPONSES_BY_LANGUAGE[language].identity);
  });

  it.each(['', '   ', 'What is the weather?', 'open notepad'])(
    'returns null for unsupported or empty input: %s',
    (question) => {
      expect(getIdentityResponse(question)).toBeNull();
    });
});

describe('automatic response language matching', () => {
  it('answers Test A (Hindi) in Hindi', () => {
    const question = 'नमस्ते AI Brother, तुम कैसे हो?';
    expect(detectResponseLanguage(question)).toBe('hindi');
    expect(getIdentityResponse(question)).toBe(BASIC_QUESTION_RESPONSES.howAreYou.hindi);
    expect(getIdentityResponse(question)).toMatch(/[\u0900-\u097F]/);
  });

  it('answers Test B (English) in English', () => {
    const question = 'Hello AI Brother, how are you?';
    expect(detectResponseLanguage(question)).toBe('english');
    expect(getIdentityResponse(question)).toBe(BASIC_QUESTION_RESPONSES.howAreYou.english);
    expect(getIdentityResponse(question)).not.toMatch(/[\u0900-\u097F]/);
  });

  it('switches language on every new message (Test C: Hindi then English)', () => {
    const hindi = 'नमस्ते AI Brother, तुम कैसे हो?';
    const english = 'Hello AI Brother, what is your name?';
    expect(getIdentityResponse(hindi, detectResponseLanguage(hindi))).toBe(
      BASIC_QUESTION_RESPONSES.howAreYou.hindi,
    );
    expect(getIdentityResponse(english, detectResponseLanguage(english))).toBe(
      IDENTITY_RESPONSES_BY_LANGUAGE.english.name,
    );
  });

  it('switches language on every new message (Test D: English then Hindi)', () => {
    const english = 'Hello AI Brother, who are you?';
    const hindi = 'तुम्हें किसने बनाया है?';
    expect(getIdentityResponse(english, detectResponseLanguage(english))).toBe(
      IDENTITY_RESPONSES_BY_LANGUAGE.english.identity,
    );
    expect(getIdentityResponse(hindi, detectResponseLanguage(hindi))).toBe(
      BASIC_QUESTION_RESPONSES.creator.hindi,
    );
  });

  it('detects Hinglish as its dominant language and replies naturally in Hinglish', () => {
    const question = 'AI Brother tum kaise ho?';
    expect(detectResponseLanguage(question)).toBe('hinglish');
    expect(getIdentityResponse(question)).toBe(BASIC_QUESTION_RESPONSES.howAreYou.hinglish);
  });

  it('uses an explicitly supplied language instead of inheriting a previous turn', () => {
    const question = 'तुम कौन हो?';
    expect(getIdentityResponse(question, 'english')).toBe(
      IDENTITY_RESPONSES_BY_LANGUAGE.english.identity,
    );
  });
});

describe('basic AI Brother questions and answers', () => {
  it('uses the declared owner name consistently', () => {
    expect(OWNER_NAME).toBe('Sachin Kumar Rathour');
  });

  it.each([
    ['introduction', 'अपना परिचय दो', 'Give your introduction', 'hindi', 'english'],
    ['whoAmI', 'मुझे बताओ मैं कौन हूँ', 'Who am I?', 'hindi', 'english'],
    ['creator', 'तुम्हें किसने बनाया?', 'Who created you?', 'hindi', 'english'],
    ['relationship', 'तुम मेरे लिए क्या हो?', 'What are you to me?', 'hindi', 'english'],
    ['capabilities', 'तुम क्या-क्या कर सकते हो?', 'What can you do?', 'hindi', 'english'],
    ['understandsHindi', 'क्या तुम हिंदी समझते हो?', 'Do you understand Hindi?', 'hindi', 'english'],
    ['understandsEnglish', 'क्या तुम English समझते हो?', 'Do you understand English?', 'hindi', 'english'],
    ['howAreYou', 'तुम कैसे हो?', 'How are you?', 'hindi', 'english'],
    [
      'personalAssistant',
      'क्या तुम मेरे Personal Assistant हो?',
      'Are you my personal assistant?',
      'hindi',
      'english',
    ],
    ['purpose', 'तुम्हारा उद्देश्य क्या है?', 'What is your purpose?', 'hindi', 'english'],
  ] as const)(
    'answers %s in the language of each new question',
    (id, hindiQuestion, englishQuestion, hindiLang, englishLang) => {
      expect(detectResponseLanguage(hindiQuestion)).toBe(hindiLang);
      expect(getIdentityResponse(hindiQuestion)).toBe(BASIC_QUESTION_RESPONSES[id].hindi);
      expect(detectResponseLanguage(englishQuestion)).toBe(englishLang);
      expect(getIdentityResponse(englishQuestion)).toBe(BASIC_QUESTION_RESPONSES[id].english);
      expect(getIdentityResponse(englishQuestion)).not.toMatch(/[\u0900-\u097F]/);
    },
  );

  it('uses the exact expected Hindi and English answers', () => {
    expect(getIdentityResponse('अपना परिचय दो')).toBe(
      'मेरा नाम AI Brother है। मुझे Sachin Kumar Rathour जी ने बनाया है। मैं उनका Personal AI Assistant हूँ। मैं उनके सवालों के जवाब देने, जानकारी खोजने, कोडिंग और कंप्यूटर से जुड़े कामों में मदद करता हूँ।',
    );
    expect(getIdentityResponse('Give your introduction')).toBe(
      'My name is AI Brother. I was created by Sachin Kumar Rathour. I am his personal AI assistant. I help with answering questions, research, coding, and computer-related tasks.',
    );
    expect(getIdentityResponse('मुझे बताओ मैं कौन हूँ')).toBe('आप Sachin Kumar Rathour जी हैं।');
    expect(getIdentityResponse('Who am I?')).toBe('You are Sachin Kumar Rathour.');
    expect(getIdentityResponse('तुम कैसे हो?')).toBe('मैं बिल्कुल बढ़िया हूँ। आपका धन्यवाद!');
    expect(getIdentityResponse('How are you?')).toBe("I'm doing great. Thank you!");
    expect(getIdentityResponse('तुम्हारा उद्देश्य क्या है?')).toBe(
      'मेरा उद्देश्य आपके कामों को आसान बनाना और एक भरोसेमंद AI Assistant के रूप में आपकी मदद करना है।',
    );
    expect(getIdentityResponse('What is your purpose?')).toBe(
      'My purpose is to make your work easier and help you as a reliable AI assistant.',
    );
  });

  it('keeps generic greetings distinct from the basic "how are you" answer', () => {
    expect(getIdentityResponse('नमस्ते')).toBe(GREETING_RESPONSES_BY_LANGUAGE.hindi);
    expect(getIdentityResponse('Hello')).toBe(GREETING_RESPONSES_BY_LANGUAGE.english);
  });

  it('replies in Hinglish when the user writes in Romanized Hindi', () => {
    expect(detectResponseLanguage('tum mere liye kya ho?')).toBe('hinglish');
    expect(getIdentityResponse('tum mere liye kya ho?')).toBe(
      BASIC_QUESTION_RESPONSES.relationship.hinglish,
    );
    expect(getIdentityResponse('kya tum hindi samajhte ho?')).toBe(
      BASIC_QUESTION_RESPONSES.understandsHindi.hinglish,
    );
  });

  it('switches between Hindi and English basic answers without carrying over language', () => {
    expect(getIdentityResponse('क्या तुम हिंदी समझते हो?')).toBe(
      BASIC_QUESTION_RESPONSES.understandsHindi.hindi,
    );
    expect(getIdentityResponse('Do you understand English?')).toBe(
      BASIC_QUESTION_RESPONSES.understandsEnglish.english,
    );
    expect(getIdentityResponse('क्या तुम मेरे Personal Assistant हो?')).toBe(
      BASIC_QUESTION_RESPONSES.personalAssistant.hindi,
    );
  });
});
