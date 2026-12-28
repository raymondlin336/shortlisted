// Decides whether a listing is in North America and is the kind of work being searched for.
const US = /\b(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\b|united states|\busa?\b|new york|nyc|san francisco|\bsf\b|seattle|boston|chicago|austin|denver|atlanta|los angeles|palo alto|mountain view|sunnyvale|san jose|california|texas|washington|virginia|michigan|florida|illinois|massachusetts|colorado|georgia|north carolina|pennsylvania|minnesota|ohio|arizona|utah|oregon|oklahoma|alabama|arkansas|new jersey|louisiana|vermont|maryland|nebraska|wisconsin|south carolina|tennessee|kentucky|new hampshire|iowa|kansas|missouri|nevada|indiana|connecticut|delaware|cupertino|san diego|dallas|houston|phoenix|charlotte|pittsburgh|santa clara|bellevue|redmond|irving|reston|ann arbor|brooklyn|oakland|san mateo|berkeley|huntsville|san antonio|columbus|beaverton|scottsdale|starbase|jersey city|menlo park|foster city|redwood city|san carlos|detroit|minneapolis|st\.? louis|kansas city|raleigh|durham|nashville|orlando|tampa|miami/i;
const CA = /canada|toronto|vancouver|montr|ottawa|calgary|edmonton|waterloo|ontario|qu[eé]bec|alberta|british columbia|manitoba|saskatchewan|nova scotia|markham|mississauga|winnipeg|halifax|kitchener|, (ON|BC|QC|AB|NS|MB|SK|NB|NL)\b/i;
const MX = /mexico|guadalajara|monterrey/i;
const INT = /united kingdom|\buk\b|england|scotland|london|india|bangalore|bengaluru|hyderabad|germany|france|paris|ireland|dublin\b(?!, (oh|ca|va|ga))|munich|belgrade|beograd|serbia|jakarta|indonesia|thailand|bangkok|bundesweit|kyiv|ukraine|milan\b|treviso|lisboa|lisbon|pozna|warszawa|warsaw|wroc|gda|krak|tampere|turku|finland|sofia|bulgaria|riyadh|saudi|cuba|cayman|south africa|cape town|bosnia|afghan|hsinchu|taipei|twn|auckland|new zealand|croatia|sri lanka|colombo|pakistan|nepal|chile|greece|emirates|abu ?dhabi|gbr|leeds|bristol|dundee|baku|panama|nigeria|estonia|lithuania|bogota|東京|austria|slovak|bangladesh|dhaka|luxemb|morocco|armenia|barcelona|madrid|kenya|egypt|cairo|oslo|norway|singapore|china|shanghai|beijing|japan|tokyo|korea|poland|spain|italy|netherlands|amsterdam|israel|tel aviv|australia|sydney|melbourne|brazil|s[aã]o paulo|switzerland|zurich|sweden|stockholm|hong kong|taiwan|romania|portugal|belgium|denmark|vietnam|philippines|manila|malaysia|czech|hungary|turkey|dubai|argentina|colombia|belarus|minsk|tunisia|\bbra\b|costa rica|iceland|reykjav|qatar|russia|moldova|chisinau|latvia|\briga\b|rotterdam|milano|\bpisa\b|valbonne|\bemea\b|\brou\b|\bcluj|slovenia|cyprus|\bmalta\b|ghana|uganda|kazakh|cambodia|\bperu\b|uruguay|ecuador|guatemala|kuwait|glasgow|manchester, (uk|eng)|christchurch|wellington, n|seville|zaragoza|antarctica/i;
export function region(loc) {
  const s = loc || '', c = CA.test(s), m = MX.test(s) && !/new mexico/i.test(s), i = INT.test(s);
  const u = US.test(s.split(/;| · /).filter((p) => !CA.test(p) && !INT.test(p)).join(';'));
  return { ok: c || u || m || !i, reg: [c && 'Canada', u && 'US', m && 'Mexico'].filter(Boolean).join(', ') || 'Not stated' };
}
const SOFT = /software|\bswe\b|\bsde\b|develop(er|ment)|programm|machine learning|\bai\b|artificial|\bml\b|\bmle\b|\bllm|data|back.?end|front.?end|full.?stack|platform|infrastructure|cloud|devops|\bsre\b|reliability|agent|deep learning|computer vision|\bnlp\b|computer science|web|mobile|\bios\b|android|security|cyber|quant|algorithm|research|robotic|autonom|perception|embedded|firmware|compiler|systems|test|\bqa\b|quality eng|automation|solutions|forward deployed|technology|technical|\bit\b|information|analy(st|tics)|product|game|graphics|simulation|kernel|gpu|network|database|blockchain|founding|engineer|scientist|technologist/i;
const OFF = /mechanical|electrical|civil|chemical|structural|manufactur|industrial eng|\bnurs|clinical|pharmac|biolog|chemist|material|marketing|\bsales\b|account(ing|ant)|human resources|\bhr\b(?!.*(ai|data|software))|legal|paralegal|supply chain|logistic|construction|\bhvac\b|welding|environmental|geolog|petroleum|nuclear|aerospace eng|aerodynam|propulsion|thermal|optic|photonic|semiconductor process|analog|\brf\b|\basic\b|\brtl\b|\bvlsi\b|physical design|circuit|power (eng|electr)|hardware (eng|design)|facilit|warehouse|tax\b|audit|underwrit|actuar|real estate|interior|architectur(al|e) (intern|design)|graphic design|\bux\b|visual design|social media|content|communications? intern|event|recruit|customer (service|success)|teacher|animal|food|culinary|lab tech|mask|packaging|process eng|field (service|eng)|plant|maintenance|vehicle dynamics|body eng|chassis|battery|sensor hardware|\bfpga\b/i;
const RESCUE = /software|\bswe\b|developer|machine learning|\bai\b|\bml\b|\bdata\b|computer science/i;
const SENIOR = /\b(senior|sr\.?|staff|principal|director|manager,|lead|head of|vp|vice president)\b(?!.*intern)/i;
const HW = /software|firmware|embedded|\bai\b|machine learning|\bdata\b|compiler|developer|programm|computer|robotic|autonom|verification|test|systems/i;
export const isIntern = (t) => /\bintern(ship|s)?\b|co-?op\b/i.test(t);
export const EARLY = /\bintern(ship|s)?\b|co-?op\b|new.?grad|graduate|early.career|entry.?level|junior|\bjr\b|associate (software|ai|ml|machine|data|dev)|engineer i\b|developer i\b|university|campus|student|apprentice|resident\b|fellow/i;
const GIG = /ai train(ing|er)|\btutor|annotat|data entry|\brater\b|online evaluator/i;
export function unrelated(role, cat = '') {
  if (GIG.test(role)) return 'gig work';
  if (SENIOR.test(role)) return 'senior title';
  if (OFF.test(role) && !RESCUE.test(role)) return 'other profession';
  if (!SOFT.test(role) && !['Software', 'AI/ML/Data', 'Quant', 'Product'].includes(cat)) return 'unrelated title';
  if (cat === 'Hardware' && !HW.test(role)) return 'hardware';
  return '';
}
const JUNKQ = /^(utm_.*|ref|source|src|gh_src|lever-source.*|lever-origin|jobboardsource|codes|iis|iisn|mode|mobile|needsredirect|jan1offset|jun1offset|width|height|bga|in_iframe|hub|lang|locale|selectedmenukey|ccid_?|jr_id|p_sid|recommendid|spread|sid|rx_.*|trid|_.*|src.*|embed|branch|embeddable|iframe|ss|from|jobpipeline|share_id|tm_.*|fbclid|gclid|domain|for|token_?)$/i;
export function norm(u) {
  try {
    const x = new URL(String(u).trim()), keep = /ultipro|ukg\.net|adp\.com|csod|paycom|recruitingbypaycor|taleo|brassring|successfactors|dayforce/.test(x.host);
    if (!/^https?:$/.test(x.protocol)) return '';
    const q = [...x.searchParams].filter(([k]) => (keep ? !/^(utm_|ref$|source$)/i.test(k) : !JUNKQ.test(k) || (k === 'for' && /greenhouse/.test(x.host)) || k === 'token')).sort().map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    return 'https://' + x.host.toLowerCase() + x.pathname.replace(/\/(apply|application|login)\/?$/i, '').replace(/\/$/, '') + (q ? '?' + q : '') + (/^#\/?[\w/-]{6,}/.test(x.hash) ? x.hash : '');
  } catch { return ''; }
}
