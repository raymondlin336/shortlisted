// Skills the rules can recognise in a posting. The ones named in settings count as yours; the rest are gaps.
export const LANGS = new Set(['Python', 'Java', 'C', 'C++', 'C#/.NET', 'Go', 'Rust', 'Ruby', 'JavaScript or TypeScript', 'Swift', 'Kotlin', 'Scala']);
export const CATALOG = [
  ['Python', /python/i], ['Java', /\bjava\b/i], ['C', /(?<![\w+#.])C(?![\w+#'’]|\.[a-z]|-level|-suite)(?=\s*(,|\/|and|or|programming|\)|;))/],
  ['PyTorch', /pytorch/i], ['LLMs', /\bllms?\b|large language|generative ai|genai/i], ['AI agents', /\bagent(s|ic)\b/i],
  ['AI coding tools', /claude|cursor|copilot|codex|ai[- ]assisted/i], ['LLM serving', /vllm|inference (serving|engine|system|optimi)|model serving|kv.?cache/i],
  ['Linux', /linux|unix/i], ['JavaScript or TypeScript', /javascript|typescript/i], ['HTML and CSS', /\bhtml|\bcss\b/i], ['FastAPI', /fastapi/i],
  ['C++', /c\+\+/i], ['C#/.NET', /c#|\.net\b/i], ['Go', /\bgolang\b|\bGo\b(?=\s*(,|\/|or\b|and\b|\)))/], ['Rust', /\brust\b/i], ['Ruby', /\bruby\b/i],
  ['React', /\breact(\.?js)?\b/i], ['Angular', /\bangular/i], ['Node.js', /node\.?js/i], ['SQL', /\bsql\b|postgres|mysql/i],
  ['AWS', /\baws\b|amazon web services/i], ['Azure', /\bazure\b/i], ['Google Cloud', /\bgcp\b|google cloud/i], ['Docker', /docker/i], ['Kubernetes', /kubernetes|\bk8s\b/i],
  ['Spark', /\bspark\b/i], ['TensorFlow', /tensorflow/i], ['Kafka', /kafka/i], ['Terraform', /terraform/i], ['Scala', /\bscala\b/i],
  ['Swift', /\bswift\b(?! (action|growth))/i], ['Kotlin', /kotlin/i], ['MATLAB', /matlab/i], ['R', /(?<![\w&.])R(?![\w&'’.])(?=\s*(,|\/|or\b|and\b|\)))/],
  ['Verilog', /verilog|vhdl/i], ['Tableau', /tableau/i], ['Power BI', /power ?bi/i], ['Spring', /spring ?boot/i], ['CUDA', /\bcuda\b/i],
  ['Salesforce', /\bapex\b|salesforce (dev|platform)/i], ['SAP', /\bSAP\b/], ['PhD-level research', /publication(s)? (record|in)|published (research|papers)/i],
];
