// The short form uses V3's answer codes, eligibility and neutral scenario wording.
import { getPath, resolveQuestion, selectAnswer } from "../survey-core.mjs";
export { selectAnswer };
export const VERSION = "xindong-international-v1";
export const NEUTRAL = ["V01", "V02"];
export const SECTIONS = [
  ["D02", "I01", "I02", "I03"],
  ["I04", "D01", "D03", "D04"],
  ["C01", "U01", "U02", "R01"],
  ["F01", "F02", "F03"],
  ["V01", "V02", "V04", "O01"],
];
export const IDS = SECTIONS.flat();
export function pathFor(answers) {
  const path = getPath(answers);
  return IDS.filter((id) => id.startsWith("I") || path.includes(id));
}

// Stable region codes are stored even when the respondent switches language.
const regions = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA
RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ
VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(/\s+/);
const cache = new Map();
function regionOptions(lang) {
  if (!cache.has(lang)) {
    const names =
      Intl.DisplayNames && new Intl.DisplayNames([lang], { type: "region" });
    const order = new Intl.Collator(lang);
    cache.set(
      lang,
      regions
        .map((value) => ({ value, label: names?.of(value) || value }))
        .sort((a, b) => order.compare(a.label, b.label)),
    );
  }
  return cache.get(lang);
}
const background = {
  I01: [
    "你主要在哪个国家或地区长大？",
    "Which country or region did you mainly grow up in?",
    {
      multiple: ["在多个国家或地区长大", "Several countries or regions"],
      other: ["其他国家或地区", "Another country or region"],
    },
  ],
  I02: [
    "你目前在哪个国家或地区就读？",
    "Which country or region are you studying in now?",
    {
      multiple: ["在多个国家或地区就读", "Several countries or regions"],
      other: ["其他国家或地区", "Another country or region"],
    },
  ],
  I03: [
    "你在主要成长地所在国家或地区以外累计生活了多久？",
    "How long in total have you lived outside the country or region where you grew up?",
    {
      none: ["从未在外生活", "Never"],
      under_one: ["不满 1 年", "Less than 1 year"],
      one_three: ["1 年至不满 3 年", "1 to under 3 years"],
      three_plus: ["3 年及以上", "3 years or more"],
      not_applicable: ["不适用", "Not applicable"],
    },
  ],
  I04: [
    "你的年龄段是？",
    "What is your age group?",
    {
      under_18: ["未满 18 岁", "Under 18"],
      age_18_20: ["18–20 岁", "18–20"],
      age_21_23: ["21–23 岁", "21–23"],
      age_24_26: ["24–26 岁", "24–26"],
      age_27_plus: ["27 岁及以上", "27 or older"],
    },
  ],
};
const en = {
  D01: [
    "What is your gender?",
    "",
    { female: "Female", male: "Male", other: "Another gender identity" },
  ],
  D02: [
    "What is your current level of study?",
    "For students currently enrolled in higher education.",
    {
      college: "Short-cycle tertiary or associate degree",
      undergrad: "Bachelor’s degree",
      graduate: "Graduate or postgraduate degree",
      other_enrolled: "Other higher education programme",
      not_enrolled: "Not currently enrolled in higher education",
    },
  ],
  D03: [
    "What is your current relationship status?",
    "",
    {
      never: "Single, never in a relationship",
      previous: "Single, previously in a relationship",
      partner: "In a mutually acknowledged relationship, including marriage",
      unclear: "Seeing someone, but the relationship is undefined",
      other: "Another situation",
    },
  ],
  D04: [
    "What is your current marital status?",
    "",
    {
      never: "Never married, including engaged",
      married: "Currently married",
      previous: "Divorced or widowed",
    },
  ],
  C01: [
    "In general, would you like to be in a stable romantic relationship right now?",
    "This includes marriage. If you have a partner, answer in general terms without evaluating your current partner.",
    {
      yes: "Yes",
      neutral: "I’m neither seeking one nor opposed to it",
      no: "No",
    },
  ],
  U01: [
    "As you feel today, would you like to get married at some point in the future?",
    "If you are divorced or widowed, you can answer about remarrying.",
    {
      yes: "Yes",
      neutral: "I’m neither hoping for it nor opposed to it",
      no: "No",
    },
  ],
  U02: [
    "Which best describes your thoughts about when to get married?",
    "Answer based on how you feel now. If you are divorced or widowed, you can answer about remarrying.",
    {
      within_ten: "I’d like to marry within the next 10 years",
      after_ten: "I’d like to marry more than 10 years from now",
      no_timeline: "I’d like to marry, but have no timeline",
      no_plan: "I currently have no plans to marry",
      unsure: "I haven’t decided whether to marry",
    },
  ],
  R01: [
    "Would you like to have children in the future?",
    "Regardless of whether or when you marry. If you already have children, answer about having more.",
    {
      yes: "Yes",
      no: "No",
      unsure: "I haven’t decided yet",
    },
  ],
  F01: [
    "How much financial pressure do everyday expenses put on you right now?",
    "Think about how you feel, regardless of who covers these costs.",
    {
      none: "None",
      small: "Low",
      medium: "Moderate",
      large: "High",
      very_large: "Very high",
    },
  ],
  F02: [
    "What matters most to you when deciding whether to marry in the future?",
    "Choose up to two, even if you are single, unsure or do not want to marry. If divorced or widowed, you can answer about remarrying.",
    {
      relationship:
        "The relationship and life together, including stability, communication and sharing responsibilities",
      practical: "Finances, housing and work arrangements",
      family: "My family’s views and expectations",
      other: "Other factors",
      none: "No particular factors",
      unsure: "Hard to say",
    },
  ],
  F03: [
    "How do you think your family feels about whether you marry in the future?",
    "Think about the family members who matter to you. Focus on whether you marry, regardless of when.",
    {
      want: "They hope I’ll marry",
      neutral: "They have no clear preference",
      oppose: "They hope I won’t marry",
      mixed: "Family members disagree",
      unsure: "I don’t know, or they haven’t said",
    },
  ],
  V01: [
    "You and your partner get jobs you both like in different cities. You expect to live apart for several years. What would you prefer?",
    "Neither partner has to be the one to move.",
    {
      distance: "Keep both opportunities and try long distance",
      same_city: "Try to live in the same city and discuss who would adjust",
      reconsider:
        "Consider ending the relationship if we can’t live in the same city long term",
    },
  ],
  V02: [
    "You both want to marry. You don’t own a home or a car, but you can afford rent and everyday travel. What would you prefer?",
    "Either partner could contribute towards a home or car.",
    {
      rent: "Marry while renting",
      home: "Own a home before getting married",
      home_and_car: "Own both a home and a car before getting married",
      other: "Another arrangement",
      unsure: "I can’t decide yet",
    },
  ],
  V04: [
    "You both want to raise children, but work would make childcare difficult. What would you consider first?",
    "You might combine several approaches. Choose the one you would consider first.",
    {
      lower_income: "The lower earner adjusts their work first",
      both_adjust: "Both partners adjust their work a little",
      outside_help: "Look into childcare or help from willing relatives",
      postpone: "Postpone plans for children and discuss them later",
    },
  ],
  O01: [
    "Is there anything else you’d like to share about future relationships or family life?",
    "Write in any language. Please leave out names, contact details and other identifying information.",
    { write: "Add a comment" },
  ],
};
const defaults = {
  declined: "Prefer not to answer",
  unsure: "I’m not sure yet",
  not_applicable: "Not applicable",
  cannot_imagine: "I can’t picture myself in this situation",
};
export function question(id, lang = "zh") {
  if (Object.hasOwn(background, id)) {
    const [zhTitle, enTitle, values] = background[id];
    const index = lang === "en" ? 1 : 0;
    const options = Object.entries({
      ...values,
      declined: ["不愿回答", defaults.declined],
    }).map(([value, labels]) => ({ value, label: labels[index] }));
    if (id === "I01" || id === "I02") options.unshift(...regionOptions(lang));
    return {
      id,
      type: "single",
      title: index ? enTitle : zhTitle,
      options,
      variant: "base",
    };
  }
  const q = resolveQuestion(id, {}, NEUTRAL);
  if (id === "D01") q.hint = "";
  if (lang === "zh") return q;
  const [title, hint, labels] = en[id];
  return {
    ...q,
    title,
    hint,
    options: q.options.map((o) => ({
      ...o,
      label: labels[o.value] ?? defaults[o.value],
    })),
  };
}
