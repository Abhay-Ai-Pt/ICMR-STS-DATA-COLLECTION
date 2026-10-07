// ICMR STS Questionnaire Data — Updated from Questionnaire.docx
// Encrypted Credential Vault & Questionnaire Definitions

function _getVaultKeyBytes() {
  const parts = [
    [73, 67, 77, 82, 35, 83, 84, 83, 36, 50, 48, 50, 54, 33],
    [86, 97, 117, 108, 116, 75, 101, 121, 42, 57, 57, 95],
    [65, 98, 104, 97, 121, 95, 83, 101, 99, 117, 114, 101]
  ];
  const out = [];
  for (const p of parts) {
    for (const b of p) out.push(b);
  }
  return out;
}

function _rc4Bytes(dataBytes, keyBytes) {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + keyBytes[i % keyBytes.length]) & 0xff;
    const t = S[i]; S[i] = S[j]; S[j] = t;
  }
  let i = 0;
  j = 0;
  const out = new Uint8Array(dataBytes.length);
  for (let idx = 0; idx < dataBytes.length; idx++) {
    i = (i + 1) & 0xff;
    j = (j + S[i]) & 0xff;
    const t = S[i]; S[i] = S[j]; S[j] = t;
    const k = S[(S[i] + S[j]) & 0xff];
    out[idx] = dataBytes[idx] ^ k;
  }
  return out;
}

function _icmrEncryptVault(plainStr) {
  const bytes = new TextEncoder().encode(plainStr);
  const enc = _rc4Bytes(bytes, _getVaultKeyBytes());
  let bin = '';
  for (let i = 0; i < enc.length; i++) bin += String.fromCharCode(enc[i]);
  return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
}

function _icmrDecryptVault(b64Str) {
  const binStr = typeof atob === 'function' ? atob(b64Str) : Buffer.from(b64Str, 'base64').toString('binary');
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  const dec = _rc4Bytes(bytes, _getVaultKeyBytes());
  return new TextDecoder().decode(dec);
}

function _icmrAuthHash(code, password) {
  const s = 'ICMR_STS_2026::' + String(code).trim().toUpperCase() + '::' + String(password).trim() + '::v1';
  const seeds = new Uint32Array([0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35]);
  const primes = new Uint32Array([0x01000193, 0x165667b1, 0x27d4eb2d, 0x045d9f3b]);
  for (let r = 0; r < 64; r++) {
    for (let idx = 0; idx < s.length; idx++) {
      const c = (s.charCodeAt(idx) + r * 17 + idx * 31) >>> 0;
      for (let lane = 0; lane < 4; lane++) {
        let h = (seeds[lane] ^ ((c + lane * 53) >>> 0)) >>> 0;
        h = Math.imul(h, primes[lane]) >>> 0;
        h = (((h << 13) | (h >>> 19)) ^ seeds[(lane + 1) & 3]) >>> 0;
        seeds[lane] = h;
      }
    }
  }
  return Array.from(seeds).map(x => x.toString(16).padStart(8, '0')).join('');
}

const _ENC_CRED_VAULT = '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';
const CREDENTIALS = JSON.parse(_icmrDecryptVault(_ENC_CRED_VAULT));
const INVIGILATOR_AUTH = CREDENTIALS;

function verifyInvigilatorPassword(code, pass) {
  const userCred = CREDENTIALS[String(code).trim().toUpperCase()];
  if (!userCred) return false;
  if (userCred.authHash) {
    return _icmrAuthHash(code, pass) === userCred.authHash;
  }
  return pass === (userCred.password || userCred.pass);
}

const QUESTIONS = [
  // === PRE-SCREENING ===
  {
    id: 'PS0', section: 'PS', sectionTitle: 'Pre-Screening — Eligibility Check',
    text: 'Is the participant eligible for the study?',
    instruction: 'Criteria: (1) Not currently pregnant, (2) Aged 18–65 years, (3) No other member from this household already enrolled. Pre-screening questions are only asked if "Not Eligible" is ticked.',
    type: 'single', required: true,
    options: [
      { value: 'Eligible', label: 'Eligible — Proceed to Questionnaire', hint: 'Meets all criteria (Age 18–65, not pregnant, first in household)' },
      { value: 'Not Eligible', label: 'Not Eligible — Ask Pre-Screening Questions', hint: 'Tick only if participant does not meet eligibility criteria' }
    ]
  },
  {
    id: 'PS1', section: 'PS', sectionTitle: 'Pre-Screening',
    text: 'Is the participant currently pregnant?',
    instruction: 'Complete BEFORE Q1. If criteria are not met, exclude.',
    type: 'single', required: true,
    conditions: [{ qId: 'PS0', op: 'eq', val: 'Not Eligible' }],
    excludeIf: 'Yes',
    options: [
      { value: 'Yes', label: 'Yes — thank and exclude' },
      { value: 'No', label: 'No — continue' }
    ]
  },
  {
    id: 'PS2', section: 'PS', sectionTitle: 'Pre-Screening',
    text: 'Is the participant aged 18–65 years?',
    type: 'single', required: true,
    conditions: [{ qId: 'PS0', op: 'eq', val: 'Not Eligible' }],
    excludeIf: 'No',
    options: [
      { value: 'Yes', label: 'Yes — continue' },
      { value: 'No', label: 'No (<18 or >65) — thank and exclude' }
    ]
  },
  {
    id: 'PS3', section: 'PS', sectionTitle: 'Pre-Screening',
    text: 'Is there already an enrolled participant from this household?',
    instruction: 'Applies when persons from different occupational groups are pre-selected.',
    type: 'single', required: true,
    conditions: [{ qId: 'PS0', op: 'eq', val: 'Not Eligible' }],
    excludeIf: 'Yes',
    options: [
      { value: 'Yes', label: 'Yes — thank and exclude' },
      { value: 'No', label: 'No — continue' }
    ]
  },

  // === SECTION A — Sociodemographic and Occupational Profile ===
  {
    id: 'Q1', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'Age (in completed years):',
    instruction: 'Eligible: 18–65 years only',
    type: 'number', required: true,
    validation: { min: 18, max: 65 },
    placeholder: 'Enter age (18-65)'
  },
  {
    id: 'Q2', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'Gender:',
    type: 'single', required: true,
    options: [
      { value: 'Male', label: 'Male' },
      { value: 'Female', label: 'Female' },
      { value: 'Other', label: 'Other' }
    ]
  },
  {
    id: 'Q3', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'Highest educational qualification:',
    type: 'single', required: true,
    options: [
      { value: 'No formal education', label: 'No formal education' },
      { value: 'Primary', label: 'Primary (up to Class 5)' },
      { value: 'Secondary', label: 'Secondary (Class 6–10)' },
      { value: 'Higher Secondary', label: 'Higher Secondary (Class 11–12)' },
      { value: 'Graduate or above', label: 'Graduate or above' }
    ]
  },
  {
    id: 'Q4', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'Approximate distance from your home to the nearest government healthcare facility:',
    type: 'single', required: true,
    options: [
      { value: '<5 km', label: 'Less than 5 km' },
      { value: '5-15 km', label: '5–15 km' },
      { value: '16-30 km', label: '16–30 km' },
      { value: '>30 km', label: 'More than 30 km' }
    ]
  },
  {
    id: 'Q4a', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'When you need medical treatment, where do you USUALLY go first?',
    type: 'single', required: true,
    options: [
      { value: 'PHC/Sub-centre', label: 'Primary Health Centre (PHC) / Sub-centre' },
      { value: 'CHC/Rural Hospital', label: 'Community Health Centre (CHC) / Rural Hospital' },
      { value: 'District Hospital/GMC', label: 'District Hospital / Government Medical College' },
      { value: 'Private doctor/Clinic', label: 'Private doctor / Clinic' },
      { value: 'Pharmacy/Chemist', label: 'Directly to Pharmacy / chemist counter' },
      { value: 'Informal practitioner', label: 'Informal / unqualified local practitioner' },
      { value: 'Manage at home', label: 'I usually manage at home without visiting anyone' }
    ]
  },
  {
    id: 'Q4b', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'When did you last visit a doctor or healthcare facility?',
    type: 'single', required: true,
    options: [
      { value: 'Within 1 month', label: 'Within last 1 month' },
      { value: '1-3 months', label: '1–3 months ago' },
      { value: '3-6 months', label: '3–6 months ago' },
      { value: '>6 months', label: 'More than 6 months ago' }
    ]
  },
  {
    id: 'Q5', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'What is your PRIMARY occupation? (Select ONE only)',
    instruction: 'Occupational overlap: classify by the activity contributing the largest share of household income in the preceding 3 months, even if that share is below 50%.',
    type: 'single', required: true,
    options: [
      { value: 'Agri wage labourer', label: 'Agricultural wage labourer — landless, paid per day (sugarcane cutter, farm helper, harvester)' },
      { value: 'Cultivator/Farmer', label: 'Cultivator / Farmer — own or leased land, seasonal income (crop, dairy, horticulture)' },
      { value: 'Informal daily-wage', label: 'Informal daily-wage worker — non-farm, daily paid (construction, vendor, loader, contract factory)' },
      { value: 'Salaried professional', label: 'Salaried professional — monthly salary (permanent factory, government, private sector, teacher)' }
    ]
  },
  {
    id: 'Q6a', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'Total number of people currently living in your household (including yourself):',
    type: 'number', required: true,
    validation: { min: 1, max: 30 },
    placeholder: 'Enter household size'
  },
  {
    id: 'Q6b', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'Total monthly household income from ALL earning members combined (in ₹):',
    instruction: 'If income varies by season, ask participant to estimate average monthly income over the past 3 months.',
    type: 'number', required: true,
    validation: { min: 0, max: 10000000 },
    placeholder: 'Enter total monthly income in ₹'
  },
  {
    id: 'Q6_SES', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'B.G. Prasad SES Classification',
    instruction: 'Auto-calculated from PCMI = Q6b ÷ Q6a. Apply CPI-IW value current at time of data collection.',
    type: 'display_ses', required: false
  },
  {
    id: 'Q6c', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'Do you currently have any antibiotics at home?',
    instruction: 'Ask participant to locate their medicine box or storage shelf now and keep it accessible for the rest of the interview.',
    type: 'single', required: true,
    options: [
      { value: 'Yes - leftover prescribed', label: 'Yes — leftover from a previous prescription' },
      { value: 'Yes - bought without Rx', label: 'Yes — bought without a prescription' },
      { value: 'No', label: 'No' }
    ]
  },
  {
    id: 'Q7', section: 'A', sectionTitle: 'Section A — Sociodemographic & Occupational Profile',
    text: 'Do you have fixed work timings that make it difficult to visit a health facility during its working hours?',
    type: 'single', required: true,
    options: [
      { value: 'Yes', label: 'Yes — my work timings make it difficult to visit a health facility' },
      { value: 'No', label: 'No — I can visit a health facility during working hours' },
      { value: 'Not applicable', label: 'Not applicable — I set my own work schedule' }
    ]
  },

  // === SECTION B — Antibiotic Use History ===
  {
    id: 'Q8a', section: 'B', sectionTitle: 'Section B — Antibiotic Use History',
    text: 'How often have you developed infections requiring treatment in the past 3 months?',
    instruction: 'Before asking, explain: "Antibiotics are medicines used to treat bacterial infections such as Azithromycin (Azee), Amoxicillin, Ciprofloxacin (Ciplox), or Metronidazole (Flagyl). They are different from pain or fever medicines like Crocin or Combiflam." Show antibiotic packaging examples if available.',
    type: 'single', required: true,
    options: [
      { value: 'Never or very rarely', label: 'Never or very rarely (once or less)' },
      { value: 'Occasionally', label: 'Occasionally (2–3 times)' },
      { value: 'Frequently', label: 'Frequently (more than 3 times)' }
    ]
  },
  {
    id: 'Q8b', section: 'B', sectionTitle: 'Section B — Antibiotic Use History',
    text: 'How many times have you taken antibiotics in the past 3 months?',
    instruction: 'If NEVER → Skip to SECTION E (Q15). Sections B, C, and D do not apply.',
    type: 'single', required: true,
    options: [
      { value: 'Never', label: 'Never', hint: 'If NEVER → Skip to Section E (Q15). Sections B, C, D do not apply.' },
      { value: 'Once', label: 'Once' },
      { value: 'Twice', label: 'Twice' },
      { value: 'Three or more', label: 'Three or more times' }
    ]
  },
  {
    id: 'Q8c', section: 'B', sectionTitle: 'Section B — Antibiotic Use History',
    text: 'For these antibiotic episodes — were they prescribed by a qualified doctor?',
    instruction: 'Qualified doctor = registered allopathic doctor. A pharmacist or chemist recommending medicine does NOT count as a prescription.',
    type: 'single', required: true,
    conditions: [{ qId: 'Q8b', op: 'neq', val: 'Never' }],
    options: [
      { value: 'All prescribed', label: 'All were prescribed by a qualified doctor', hint: '→ Continue to Q9, then skip to Section D' },
      { value: 'Some prescribed', label: 'Some prescribed, some taken on my own', hint: '→ Continue to Q9' },
      { value: 'All self-medicated', label: 'All were taken on my own without prescription', hint: '→ Continue to Q9' }
    ]
  },
  {
    id: 'Q8d', section: 'B', sectionTitle: 'Section B — Antibiotic Use History',
    text: 'Can you show a prescription slip, antibiotic packaging, or pharmacy bill?',
    instruction: 'Optional — do not insist. Refer to medicine box located at Q6c.',
    type: 'single', required: false,
    conditions: [{ qId: 'Q8b', op: 'neq', val: 'Never' }],
    options: [
      { value: 'Verified', label: 'Yes — shown and verified' },
      { value: 'Unclear', label: 'Shown but name / details unclear' },
      { value: 'Not available', label: 'No — not available' }
    ]
  },
  {
    id: 'Q9', section: 'B', sectionTitle: 'Section B — Antibiotic Use History',
    text: 'What illness or symptom(s) did you take antibiotics for? (Select all that apply)',
    instruction: 'For your last 2–3 antibiotic episodes combined — both prescribed AND self-medicated.',
    type: 'multi', required: true,
    conditions: [{ qId: 'Q8b', op: 'neq', val: 'Never' }],
    hasOther: true,
    options: [
      { value: 'Fever / body ache', label: 'Fever / body ache' },
      { value: 'Suspected typhoid', label: 'Suspected typhoid / prolonged or high fever' },
      { value: 'Cough / cold / sore throat', label: 'Cough / cold / sore throat' },
      { value: 'Diarrhoea / stomach infection', label: 'Diarrhoea / stomach infection' },
      { value: 'UTI', label: 'Urinary tract infection (burning during urination)' },
      { value: 'Skin infection', label: 'Skin infection / wound / cut' },
      { value: 'Toothache', label: 'Toothache / dental / mouth infection' },
      { value: 'Eye/ear infection', label: 'Eye infection / ear infection' }
    ]
  },
  {
    id: 'Q9a', section: 'B', sectionTitle: 'Section B — Antibiotic Use History',
    text: 'Do you remember the name of the antibiotic, or can you show the packaging?',
    instruction: 'Most recent episode only. Optional — use symptom from Q9 to guide recall (e.g., for URTI probe for Azee/Azithromycin; for UTI probe for Ciplox/Ciprofloxacin).',
    type: 'single', required: false,
    conditions: [{ qId: 'Q8b', op: 'neq', val: 'Never' }],
    options: [
      { value: 'Yes', label: 'Yes — name / brand recalled or shown' },
      { value: 'Uncertain', label: 'Uncertain / partially recalls' },
      { value: 'No', label: 'No, cannot recall' }
    ]
  },
  {
    id: 'Q9a_class', section: 'B', sectionTitle: 'Section B — Antibiotic Use History',
    text: 'Classify the antibiotic using best available information:',
    instruction: 'Interviewer to classify based on name/packaging from Q9a.',
    type: 'single', required: false,
    conditions: [
      { qId: 'Q8b', op: 'neq', val: 'Never' },
      { qId: 'Q9a', op: 'neq', val: 'No' }
    ],
    options: [
      { value: 'Penicillins', label: 'Penicillins (amoxicillin, amoxicillin-clavulanate)' },
      { value: 'Macrolides', label: 'Macrolides (azithromycin, clarithromycin)' },
      { value: 'Fluoroquinolones', label: 'Fluoroquinolones (ciprofloxacin, norfloxacin)' },
      { value: 'Nitroimidazoles', label: 'Nitroimidazoles (metronidazole, tinidazole)' },
      { value: 'Cephalosporins', label: 'Cephalosporins (cefixime, cefpodoxime)' },
      { value: 'Sulphonamides', label: 'Sulphonamides (cotrimoxazole)' },
      { value: 'Tetracyclines', label: 'Tetracyclines (doxycycline)' },
      { value: 'Unable to classify', label: 'Unable to classify' }
    ],
    hasOther: true
  },

  // === SECTION C — Self-Medication Practices ===
  {
    id: 'Q10', section: 'C', sectionTitle: 'Section C — Self-Medication Practices',
    text: 'Who advised or influenced your decision to take the antibiotic without a prescription? (Select all that apply)',
    instruction: 'Ask Q10–Q12 ONLY if Q8c shows any self-medicated (unprescribed) episodes. Most recent episode.',
    type: 'multi', required: true, hasOther: true,
    conditions: [
      { qId: 'Q8b', op: 'neq', val: 'Never' },
      { qId: 'Q8c', op: 'neq', val: 'All prescribed' }
    ],
    options: [
      { value: 'Pharmacist', label: 'Pharmacist / chemist at the shop' },
      { value: 'Family/friend', label: 'Family member / friend / neighbour' },
      { value: 'ASHA/ANM', label: 'ASHA / community health worker / ANM' },
      { value: 'Own experience', label: 'Decided on my own based on past experience' },
      { value: 'Internet/AI', label: 'Internet / Google / ChatGPT or other AI tool' },
      { value: 'WhatsApp/social media', label: 'WhatsApp message / social media group recommendation' },
      { value: 'Local practitioner', label: 'Local / informal practitioner' }
    ]
  },
  {
    id: 'Q11', section: 'C', sectionTitle: 'Section C — Self-Medication Practices',
    text: 'Where did you obtain the antibiotic? (Select all that apply)',
    type: 'multi', required: true, hasOther: true,
    conditions: [
      { qId: 'Q8b', op: 'neq', val: 'Never' },
      { qId: 'Q8c', op: 'neq', val: 'All prescribed' }
    ],
    options: [
      { value: 'Pharmacy without Rx', label: 'Bought directly from pharmacy without prescription' },
      { value: 'Leftover', label: 'Used leftover antibiotics from a previous course' },
      { value: 'Borrowed', label: 'Borrowed from family member / friend / neighbour' },
      { value: 'Injection by compounder', label: 'Given as injection by local compounder / practitioner (without prescription)' },
      { value: 'Ordered online', label: 'Ordered online (PharmEasy, 1mg, etc.)' }
    ]
  },
  {
    id: 'Q12', section: 'C', sectionTitle: 'Section C — Self-Medication Practices',
    text: 'What was the MAIN reason you did NOT consult a doctor first? (Select up to 3)',
    type: 'multi', required: true, hasOther: true, maxSelect: 3,
    conditions: [
      { qId: 'Q8b', op: 'neq', val: 'Never' },
      { qId: 'Q8c', op: 'neq', val: 'All prescribed' }
    ],
    options: [
      { value: 'Fear of losing wages', label: 'Fear of losing daily wages / income by taking time off work' },
      { value: 'Work timings difficult', label: 'Work timings made it difficult to visit a health facility' },
      { value: 'Peak work period', label: 'Peak work period (harvest / exams / year-end deadlines) — could not leave work' },
      { value: 'Too exhausted', label: 'Too exhausted after physical work to travel to a health facility' },
      { value: 'Facility too far', label: 'Health facility too far from home' },
      { value: 'Too expensive', label: 'Consultation and medicines too expensive' },
      { value: 'Long waiting', label: 'Long waiting time at health facility' },
      { value: 'Felt minor', label: 'Condition felt minor — did not seem necessary' },
      { value: 'Previous success', label: 'Previous successful experience with the same antibiotic' }
    ]
  },

  // === SECTION D — Antibiotic Course Adherence ===
  {
    id: 'Q13', section: 'D', sectionTitle: 'Section D — Antibiotic Course Adherence',
    text: 'Did you complete the full antibiotic course?',
    instruction: 'For prescribed episodes: "completing the full course" means finishing what the doctor directed. For self-medicated episodes: "completing the full course" means finishing the duration the participant intended when they started.',
    type: 'single', required: true,
    conditions: [{ qId: 'Q8b', op: 'neq', val: 'Never' }],
    options: [
      { value: 'Yes', label: 'Yes — completed the full course', hint: '→ Skip to Section E (Q15)' },
      { value: 'No', label: 'No — stopped before finishing', hint: '→ Continue to Q14' },
      { value: 'Dont know', label: "Don't know / Not sure", hint: 'Treated as non-adherent for analysis → Continue to Q14' }
    ]
  },
  {
    id: 'Q14', section: 'D', sectionTitle: 'Section D — Antibiotic Course Adherence',
    text: 'Why did you stop the antibiotic before completing the full course? (Select all that apply)',
    type: 'multi', required: true, hasOther: true,
    conditions: [
      { qId: 'Q8b', op: 'neq', val: 'Never' },
      { qId: 'Q13', op: 'neq', val: 'Yes' }
    ],
    options: [
      { value: 'Felt better', label: 'Felt better — symptoms improved' },
      { value: 'Return to work', label: 'Had to return to work — no time to collect remaining medicines' },
      { value: 'Could not afford', label: 'Could not afford to buy remaining medicines' },
      { value: 'Forgot', label: 'Forgot to take the remaining doses' },
      { value: 'Side effects', label: 'Experienced side effects (nausea, stomach upset, rash, etc.)' },
      { value: 'Medicine finished', label: 'Medicine finished / ran out — could not find at pharmacy' },
      { value: 'Told to stop', label: 'Was told by someone that stopping was sufficient' }
    ]
  },

  // === SECTION E — Healthcare Access Barriers ===
  {
    id: 'Q15', section: 'E', sectionTitle: 'Section E — Healthcare Access Barriers',
    text: 'How much total time does ONE complete visit to a doctor or health facility typically take? (Including travel, waiting, and consultation)',
    instruction: 'Answer based on your usual situation for accessing healthcare.',
    type: 'single', required: true,
    options: [
      { value: '<2 hours', label: 'Less than 2 hours' },
      { value: '2-4 hours', label: '2–4 hours (approximately half a day)' },
      { value: '>4 hours', label: 'More than 4 hours (full day)' }
    ]
  },
  {
    id: 'Q16', section: 'E', sectionTitle: 'Section E — Healthcare Access Barriers',
    text: 'When you take time off work to visit a doctor or health facility, do you lose income?',
    type: 'single', required: true,
    options: [
      { value: 'Full day wages', label: 'Yes — I lose a full day\'s wages or income' },
      { value: 'Partial income', label: 'Yes — I lose partial income' },
      { value: 'Paid leave', label: 'No — my employer provides paid medical leave / salary continues' },
      { value: 'Not applicable', label: 'Not applicable — I have no regular income / I am not currently employed' }
    ]
  },
  {
    id: 'Q17', section: 'E', sectionTitle: 'Section E — Healthcare Access Barriers',
    text: 'Approximately how much does ONE complete visit to a doctor or health facility cost you in total? (Travel + consultation + medicines, in ₹)',
    type: 'single', required: true,
    options: [
      { value: '<200', label: 'Less than ₹200' },
      { value: '200-500', label: '₹200 – ₹500' },
      { value: '501-1000', label: '₹501 – ₹1,000' },
      { value: '>1000', label: 'More than ₹1,000' }
    ]
  },
  {
    id: 'Q18', section: 'E', sectionTitle: 'Section E — Healthcare Access Barriers',
    text: 'During your BUSIEST work period (harvest / year-end deadlines / peak construction / exam period) — is it harder to visit a doctor or health facility?',
    type: 'single', required: true,
    options: [
      { value: 'Very difficult', label: 'Yes — very difficult during my busiest work period' },
      { value: 'Somewhat difficult', label: 'Somewhat difficult' },
      { value: 'Can manage', label: 'No — I can manage to go even during busy periods' },
      { value: 'Not applicable', label: 'Not applicable — my work does not have predictable busy periods' }
    ]
  },

  // === SECTION F — Antibiotic Knowledge Score ===
  {
    id: 'QK1', section: 'F', sectionTitle: 'Section F — Antibiotic Knowledge Score',
    text: 'Antibiotics are effective for treating viral infections like the common cold and flu.',
    instruction: 'Read each statement aloud. Ask: TRUE, FALSE, or DON\'T KNOW. There are no right or wrong answers.',
    type: 'single', required: true, correctAnswer: 'False',
    options: [
      { value: 'True', label: 'True' },
      { value: 'False', label: 'False' },
      { value: 'Dont know', label: "Don't Know" }
    ]
  },
  {
    id: 'QK2', section: 'F', sectionTitle: 'Section F — Antibiotic Knowledge Score',
    text: 'Even if you feel better, you should complete the full course of antibiotics as prescribed.',
    instruction: 'Read aloud. Ask: TRUE, FALSE, or DON\'T KNOW.',
    type: 'single', required: true, correctAnswer: 'True',
    options: [
      { value: 'True', label: 'True' },
      { value: 'False', label: 'False' },
      { value: 'Dont know', label: "Don't Know" }
    ]
  },
  {
    id: 'QK3', section: 'F', sectionTitle: 'Section F — Antibiotic Knowledge Score',
    text: 'Taking antibiotics when not needed can make bacteria resistant and harder to treat in the future.',
    instruction: 'Read aloud. Ask: TRUE, FALSE, or DON\'T KNOW.',
    type: 'single', required: true, correctAnswer: 'True',
    options: [
      { value: 'True', label: 'True' },
      { value: 'False', label: 'False' },
      { value: 'Dont know', label: "Don't Know" }
    ]
  },
  {
    id: 'QK4', section: 'F', sectionTitle: 'Section F — Antibiotic Knowledge Score',
    text: 'It is safe to use leftover antibiotics from a previous illness if you have similar symptoms again.',
    instruction: 'Read aloud. Ask: TRUE, FALSE, or DON\'T KNOW.',
    type: 'single', required: true, correctAnswer: 'False',
    options: [
      { value: 'True', label: 'True' },
      { value: 'False', label: 'False' },
      { value: 'Dont know', label: "Don't Know" }
    ]
  },
  {
    id: 'QK5', section: 'F', sectionTitle: 'Section F — Antibiotic Knowledge Score',
    text: 'Antibiotics should only be taken when prescribed by a qualified doctor.',
    instruction: 'Read aloud. Ask: TRUE, FALSE, or DON\'T KNOW.',
    type: 'single', required: true, correctAnswer: 'True',
    options: [
      { value: 'True', label: 'True' },
      { value: 'False', label: 'False' },
      { value: 'Dont know', label: "Don't Know" }
    ]
  },

  // === INVESTIGATOR SUMMARY ===
  {
    id: 'nonadherence_type', section: 'summary', sectionTitle: 'Investigator Summary',
    text: 'Non-adherence type:',
    instruction: 'Classify based on Q13 and Q14 responses.',
    type: 'single', required: false,
    options: [
      { value: 'Intentional', label: 'Intentional — active choice to stop (e.g., felt better, told it was enough)' },
      { value: 'Unintentional', label: 'Unintentional — supply, cost, or recall failure (e.g., ran out, forgot, too expensive)' },
      { value: 'N/A', label: 'N/A' }
    ]
  },
  {
    id: 'interview_language', section: 'summary', sectionTitle: 'Investigator Summary',
    text: 'Language of interview:',
    type: 'single', required: true,
    options: [
      { value: 'Marathi', label: 'Marathi' },
      { value: 'Hindi', label: 'Hindi' },
      { value: 'English', label: 'English' }
    ]
  },
  {
    id: 'notes', section: 'summary', sectionTitle: 'Investigator Summary',
    text: 'Any issues or notes from the interview:',
    instruction: 'Optional — record any observations or difficulties.',
    type: 'textarea', required: false,
    placeholder: 'Enter notes here (optional)...'
  }
];

// SES Classification helper
function calculateSES(pcmi) {
  if (pcmi > 9500) return { class: 'I', label: 'Class I (Upper)', pcmi };
  if (pcmi >= 4700) return { class: 'II', label: 'Class II (Upper Middle)', pcmi };
  if (pcmi >= 2820) return { class: 'III', label: 'Class III (Middle)', pcmi };
  if (pcmi >= 1410) return { class: 'IV', label: 'Class IV (Lower Middle)', pcmi };
  return { class: 'V', label: 'Class V (Lower)', pcmi };
}

// Knowledge score helper
function calculateKnowledgeScore(answers) {
  const knowledgeQs = QUESTIONS.filter(q => q.correctAnswer);
  let score = 0;
  knowledgeQs.forEach(q => {
    if (answers[q.id] === q.correctAnswer) score++;
  });
  return score;
}
