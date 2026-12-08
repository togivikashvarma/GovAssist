"""
Multilingual NLP pipeline for citizen queries.

Steps:
  1. Language identification (Unicode script analysis + lexical markers, incl. Hinglish)
  2. Normalisation & tokenisation (Indic-script aware)
  3. Intent / sector classification (multilingual keyword lexicon)
  4. Query-type detection (eligibility, documents, how-to-apply, benefits ...)
  5. Scheme retrieval with a TF-IDF vector-space index (cosine similarity)
The retrieved schemes are passed as grounded context to Google Gemini.
"""
import math
import re
from collections import Counter

LANGUAGES = {
    "en": {"name": "English", "native": "English", "speech": "en-IN"},
    "hi": {"name": "Hindi", "native": "हिन्दी", "speech": "hi-IN"},
    "hinglish": {"name": "Hinglish (Hindi in Latin script)", "native": "Hinglish", "speech": "hi-IN"},
    "bn": {"name": "Bengali", "native": "বাংলা", "speech": "bn-IN"},
    "ta": {"name": "Tamil", "native": "தமிழ்", "speech": "ta-IN"},
    "te": {"name": "Telugu", "native": "తెలుగు", "speech": "te-IN"},
    "mr": {"name": "Marathi", "native": "मराठी", "speech": "mr-IN"},
    "gu": {"name": "Gujarati", "native": "ગુજરાતી", "speech": "gu-IN"},
    "kn": {"name": "Kannada", "native": "ಕನ್ನಡ", "speech": "kn-IN"},
    "ml": {"name": "Malayalam", "native": "മലയാളം", "speech": "ml-IN"},
    "pa": {"name": "Punjabi", "native": "ਪੰਜਾਬੀ", "speech": "pa-IN"},
    "or": {"name": "Odia", "native": "ଓଡ଼ିଆ", "speech": "or-IN"},
    "ur": {"name": "Urdu", "native": "اردو", "speech": "ur-IN"},
}

SCRIPT_RANGES = [
    (0x0900, 0x097F, "hi"),  # Devanagari (Hindi / Marathi)
    (0x0980, 0x09FF, "bn"),
    (0x0A00, 0x0A7F, "pa"),
    (0x0A80, 0x0AFF, "gu"),
    (0x0B00, 0x0B7F, "or"),
    (0x0B80, 0x0BFF, "ta"),
    (0x0C00, 0x0C7F, "te"),
    (0x0C80, 0x0CFF, "kn"),
    (0x0D00, 0x0D7F, "ml"),
    (0x0600, 0x06FF, "ur"),
]

MARATHI_MARKERS = {"आहे", "आहेत", "मला", "माझे", "माझा", "माझी", "कसा", "कसे", "कशी", "साठी", "करावा",
                   "करायचा", "मिळेल", "काय", "आणि", "नाही", "योजनेसाठी", "कोणती"}
HINDI_MARKERS = {"है", "हैं", "मुझे", "क्या", "कैसे", "के", "लिए", "मेरा", "मेरी", "नहीं", "और", "कौन"}
HINGLISH_MARKERS = {"kya", "hai", "hain", "kaise", "kaun", "mujhe", "mera", "meri", "chahiye", "milega",
                    "milegi", "karna", "karu", "kare", "batao", "bataye", "sarkari", "yojna", "liye",
                    "kitna", "kitne", "paisa", "kisaan", "nahi", "aur", "kaha", "kahan", "kab", "ghar"}

STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "to", "of", "and", "or", "in", "on", "for", "with",
    "i", "me", "my", "we", "you", "your", "it", "this", "that", "what", "which", "who", "how", "can", "do",
    "does", "did", "about", "from", "by", "at", "as", "please", "tell", "give", "get", "want", "need",
    "there", "any", "some", "am", "will", "would", "should", "could", "under", "scheme", "schemes",
    "yojana", "government", "govt", "india", "indian", "know", "information", "details", "apply",
    "है", "हैं", "के", "की", "का", "में", "से", "को", "और", "क्या", "कैसे", "मुझे", "लिए", "योजना",
    "kya", "hai", "hain", "ke", "ki", "ka", "me", "mein", "se", "ko", "aur", "kaise", "mujhe", "liye",
}

# Sector lexicon – English, Hindi (Devanagari), Hinglish and a few other Indian languages
CATEGORY_LEXICON = {
    "Agriculture": ["farmer", "farm", "farming", "agriculture", "crop", "kisan", "kisaan", "soil", "seed",
                    "fertilizer", "harvest", "irrigation", "किसान", "खेती", "फसल", "कृषि", "मिट्टी",
                    "শেতকরী", "কৃষক", "விவசாய", "రైతు", "ರೈತ", "കർഷക", "ખેડૂત", "ਕਿਸਾਨ", "शेतकरी"],
    "Health": ["health", "hospital", "medical", "medicine", "treatment", "insurance", "disease",
               "doctor", "surgery", "ayushman", "abha", "स्वास्थ्य", "अस्पताल", "इलाज", "दवा", "आयुष्मान",
               "ilaj", "dawai", "aspatal", "সাস্থ্য", "சுகாதார", "ఆరోగ్య", "ಆರೋಗ್ಯ", "ആരോഗ്യ", "આરોગ્ય"],
    "Housing": ["house", "housing", "home", "awas", "shelter", "flat", "construction", "पक्का", "मकान",
                "घर", "आवास", "ghar", "makaan", "makan", "வீடு", "ఇల్లు", "ಮನೆ", "വീട്", "ઘર", "ঘর"],
    "Education": ["education", "student", "scholarship", "school", "college", "study", "studies", "loan",
                  "university", "fees", "शिक्षा", "छात्र", "छात्रवृत्ति", "पढ़ाई", "padhai", "chhatravriti",
                  "கல்வி", "విద్య", "ಶಿಕ್ಷಣ", "വിദ്യാഭ്യാസ", "શિક્ષણ", "শিক্ষা"],
    "Employment & Skills": ["job", "jobs", "employment", "work", "unemployed", "skill", "skills",
                            "training", "wage", "career", "naukri", "rozgar", "रोजगार", "नौकरी", "कौशल",
                            "मजदूरी", "வேலை", "ఉద్యోగ", "ಉದ್ಯೋಗ", "തൊഴിൽ", "રોજગાર", "চাকরি"],
    "Banking & Finance": ["bank", "account", "insurance", "savings", "pension", "premium", "life",
                          "accident", "jan", "dhan", "बैंक", "खाता", "बीमा", "bima", "khata"],
    "Women & Child": ["women", "woman", "girl", "daughter", "pregnant", "pregnancy", "mother",
                      "maternity", "child", "beti", "mahila", "महिला", "बेटी", "गर्भवती", "बालिका", "मातृत्व"],
    "Social Security & Pension": ["pension", "old", "elderly", "senior", "widow", "disabled",
                                  "disability", "labour", "labor", "worker", "unorganised", "unorganized",
                                  "पेंशन", "वृद्धा", "विधवा", "दिव्यांग", "श्रमिक", "मजदूर", "budhapa"],
    "Business & Entrepreneurship": ["business", "loan", "startup", "entrepreneur", "msme", "vendor",
                                    "shop", "enterprise", "artisan", "self-employed", "mudra", "udyam",
                                    "व्यापार", "व्यवसाय", "उद्योग", "कारोबार", "dhandha", "vyapar"],
    "Citizen Services": ["aadhaar", "aadhar", "pan", "passport", "voter", "driving", "licence", "license",
                         "ration", "card", "certificate", "digilocker", "document", "id", "आधार",
                         "पासपोर्ट", "राशन", "मतदाता", "लाइसेंस", "प्रमाण"],
    "Energy & Utilities": ["gas", "lpg", "cylinder", "electricity", "solar", "bijli", "power",
                           "rooftop", "गैस", "सिलेंडर", "बिजली", "सौर", "ujjwala"],
}

QUERY_TYPES = {
    "eligibility": ["eligible", "eligibility", "qualify", "who can", "criteria", "पात्र", "पात्रता",
                    "patrata", "eligible hu", "kaun le sakta"],
    "documents": ["document", "documents", "papers", "proof", "required", "दस्तावेज", "कागजात",
                  "kagaz", "kagzat", "dastavej"],
    "how_to_apply": ["apply", "application", "register", "registration", "enrol", "enroll", "process",
                     "steps", "आवेदन", "रजिस्ट्रेशन", "बनवा", "बनाएं", "बनाना", "aavedan", "avedan", "kaise kare",
                     "banwana", "banwaye", "banaye", "form"],
    "benefits": ["benefit", "benefits", "amount", "how much", "money", "subsidy", "लाभ", "राशि",
                 "फायदा", "fayda", "kitna", "paisa"],
    "status": ["status", "track", "check", "installment", "instalment", "स्थिति", "kist", "किस्त"],
}

GREETINGS = {"hi", "hello", "hey", "namaste", "namaskar", "नमस्ते", "नमस्कार", "vanakkam", "வணக்கம்",
             "హలో", "ನಮಸ್ಕಾರ", "നമസ്കാരം", "নমস্কার", "sat", "good morning", "good evening"}

_TOKEN_RE = re.compile(r"[a-z0-9ऀ-෿؀-ۿ]+")


def detect_language(text: str) -> dict:
    """Identify the language of a query using script analysis and lexical markers."""
    counts = Counter()
    latin = 0
    for ch in text:
        cp = ord(ch)
        if ("a" <= ch.lower() <= "z"):
            latin += 1
            continue
        for lo, hi, code in SCRIPT_RANGES:
            if lo <= cp <= hi:
                counts[code] += 1
                break
    total = latin + sum(counts.values())
    if total == 0:
        return {"code": "en", "confidence": 0.0, "script": "unknown"}

    if counts:
        code, n = counts.most_common(1)[0]
        if n >= latin:
            script = "Devanagari" if code == "hi" else "native"
            if code == "hi":
                words = set(tokenize(text, keep_stopwords=True))
                mr = len(words & MARATHI_MARKERS)
                hi_ = len(words & HINDI_MARKERS)
                if mr > hi_:
                    code = "mr"
            return {"code": code, "confidence": round(n / total, 2), "script": script}

    words = set(tokenize(text, keep_stopwords=True))
    hits = len(words & HINGLISH_MARKERS)
    if hits >= 2 or (hits >= 1 and len(words) <= 3):
        return {"code": "hinglish", "confidence": round(min(1.0, hits / max(len(words), 1) * 2), 2),
                "script": "Latin"}
    return {"code": "en", "confidence": round(latin / total, 2), "script": "Latin"}


def _stem(tok: str) -> str:
    if tok.isascii() and len(tok) > 4:
        for suf in ("ings", "ing", "ies", "ed", "es", "s"):
            if tok.endswith(suf) and len(tok) - len(suf) >= 3:
                return tok[: -len(suf)] + ("y" if suf == "ies" else "")
    return tok


def tokenize(text: str, keep_stopwords: bool = False) -> list:
    toks = _TOKEN_RE.findall(text.lower())
    if not keep_stopwords:
        toks = [t for t in toks if t not in STOPWORDS and len(t) > 1]
    return toks


def normalize_tokens(text: str) -> list:
    return [_stem(t) for t in tokenize(text)]


def classify_category(text: str) -> tuple:
    low = text.lower()
    toks = set(tokenize(text, keep_stopwords=True))
    scores = Counter()
    for cat, words in CATEGORY_LEXICON.items():
        for w in words:
            w_low = w.lower()
            if (w_low in toks) or (not w_low.isascii() and w_low in low) or (" " in w_low and w_low in low):
                scores[cat] += 1
    if not scores:
        return "General", 0.0
    cat, n = scores.most_common(1)[0]
    return cat, round(n / sum(scores.values()), 2)


def classify_query_type(text: str) -> str:
    low = text.lower()
    toks = set(tokenize(text, keep_stopwords=True))
    stripped = low.strip(" !.?,")
    if stripped in GREETINGS or (toks and toks <= GREETINGS):
        return "greeting"
    best, best_n = "general_info", 0
    for qtype, words in QUERY_TYPES.items():
        n = sum(1 for w in words if (w in toks) or (" " in w and w in low) or (not w.isascii() and w in low))
        if n > best_n:
            best, best_n = qtype, n
    return best


class SchemeIndex:
    """TF-IDF vector space model over the scheme knowledge base."""

    def __init__(self):
        self.docs = []
        self.vectors = []
        self.idf = {}

    def build(self, schemes: list) -> None:
        self.docs = schemes
        tokenized = []
        for s in schemes:
            text = " ".join([
                (s["title"] + " ") * 3,
                s["category"], s.get("keywords") or "", (s.get("keywords") or "") + " ",
                s.get("description") or "", s.get("benefits") or "", s.get("eligibility") or "",
            ])
            tokenized.append(normalize_tokens(text))
        n = len(tokenized)
        df = Counter()
        for toks in tokenized:
            df.update(set(toks))
        self.idf = {t: math.log((n + 1) / (c + 1)) + 1 for t, c in df.items()}
        self.vectors = [self._vec(toks) for toks in tokenized]

    def _vec(self, toks: list) -> dict:
        tf = Counter(toks)
        vec = {t: (1 + math.log(c)) * self.idf.get(t, 0) for t, c in tf.items() if t in self.idf}
        norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        return {t: v / norm for t, v in vec.items()}

    def search(self, query: str, top_k: int = 3, category: str = None, min_score: float = 0.08) -> list:
        qtoks = normalize_tokens(query)
        if not qtoks or not self.docs:
            return []
        qvec = self._vec(qtoks)
        low = query.lower()
        results = []
        for doc, dvec in zip(self.docs, self.vectors):
            score = sum(w * dvec.get(t, 0) for t, w in qvec.items())
            if category and doc["category"] == category:
                score += 0.12
            # native-script keyword match (helps Hindi and other Indic queries)
            for kw in (doc.get("keywords") or "").split(","):
                kw = kw.strip().lower()
                if kw and not kw.isascii() and kw in low:
                    score += 0.25
            if score >= min_score:
                results.append((round(score, 3), doc))
        results.sort(key=lambda x: x[0], reverse=True)
        if results:
            best = results[0][0]
            results = [r for r in results if r[0] >= best * 0.45]
        if not results and category:
            # sector-level fallback (e.g. languages with few lexical overlaps)
            results = [(0.1, d) for d in self.docs if d["category"] == category]
        return results[:top_k]


def analyze(text: str, index: SchemeIndex, language_override: str = "auto") -> dict:
    lang = detect_language(text)
    if language_override and language_override != "auto" and language_override in LANGUAGES:
        lang = {**lang, "code": language_override, "overridden": True}
    category, cat_conf = classify_category(text)
    qtype = classify_query_type(text)
    matches = index.search(text, top_k=3, category=None if category == "General" else category)
    if category == "General" and matches:
        category = matches[0][1]["category"]
    return {
        "language": lang,
        "category": category,
        "category_confidence": cat_conf,
        "query_type": qtype,
        "tokens": normalize_tokens(text)[:25],
        "matches": [{"score": s, "scheme": d} for s, d in matches],
    }
