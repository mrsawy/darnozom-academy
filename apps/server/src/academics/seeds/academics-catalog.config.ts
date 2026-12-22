/**
 * Academic catalog.
 *
 * Sources, in order of authority:
 * 1. The workbook «متابعة المناهج والمجموعات (٣-١١ سنة)»: the full العلوم الشرعية plan for ages 3–11, with subject
 *    and session count per course, in the workbook's teaching order.
 * 2. islamleadersacademy.com (program-quran, program-sharia, program-skills and the eight stage pages): the stages
 *    and their ages, the complete القرآن الكريم plan, and the course names the site shows for the other stages.
 *
 * The site lists only the first 6–8 names of each stage's courses and a "+N" count for the rest, so the other
 * stages are partial. Courses without a subject or `suggestedSessions` have none published yet; fill them in
 * from the Courses tab. A course's `order` is its position among its level's rows for that program.
 */

export interface CatalogLevelEntry {
  name: string;
  order: number;
  /** Platform age ranges overlapping these ages are attached to the level. `max: null` = open-ended. */
  ages: { min: number; max: number | null };
}

export interface CatalogCourseEntry {
  level: string;
  name: string;
  subject?: string;
  suggestedSessions?: number;
  description?: string;
}

export interface CatalogProgramEntry {
  name: string;
  courses: CatalogCourseEntry[];
}

const MAHD = 'المهد';
const BARAEM = 'البراعم';
const ASHBAL = 'الأشبال والزهرات';
const FITYAN = 'الفتيان والفتيات';
const NASHIA = 'الناشئة';
const TALAEE = 'الطلائع';
const SHABAB = 'الشباب';
const KHIRRIJUN = 'الخريجون';

export const CATALOG_LEVELS: CatalogLevelEntry[] = [
  { name: MAHD, order: 1, ages: { min: 1.5, max: 3 } },
  { name: BARAEM, order: 2, ages: { min: 3, max: 5 } },
  { name: ASHBAL, order: 3, ages: { min: 6, max: 8 } },
  { name: FITYAN, order: 4, ages: { min: 9, max: 11 } },
  { name: NASHIA, order: 5, ages: { min: 12, max: 14 } },
  { name: TALAEE, order: 6, ages: { min: 15, max: 17 } },
  { name: SHABAB, order: 7, ages: { min: 18, max: 22 } },
  { name: KHIRRIJUN, order: 8, ages: { min: 22, max: null } },
];

const AQEEDA = 'العقيدة والإيمان';
const SEERA = 'السير والتاريخ';
const AKHLAQ = 'الأخلاق والتزكية';
const HADITH = 'الحديث';
const TAFSEER = 'التفسير';
const FIQH = 'الفقه';
const DAWA = 'الفكر والدعوة';

const TILAWA = 'التلاوة والتجويد';
const HIFZ = 'الحفظ';
const TADABBUR = 'التفسير والتدبر';

/** Courses published by the site for a stage, without subject or session count. */
const site = (level: string, names: string[]): CatalogCourseEntry[] => names.map((name) => ({ level, name }));

/** A Quran course: [name, subject]. */
const quran = (level: string, rows: [string, string][]): CatalogCourseEntry[] => rows.map(([name, subject]) => ({ level, name, subject }));

const SHARIA_WORKBOOK: CatalogCourseEntry[] = [
  { level: BARAEM, subject: AQEEDA, name: 'أسماء الله الحسنى ١', suggestedSessions: 12 },
  { level: BARAEM, subject: SEERA, name: 'حكايات مع الرسول ﷺ', suggestedSessions: 8 },
  { level: BARAEM, subject: SEERA, name: 'قصص الحيوان في القرآن ١', suggestedSessions: 12 },
  { level: BARAEM, subject: AKHLAQ, name: 'آداب المسلم الصغير (مغامرات بندق في غابة الآداب)', suggestedSessions: 12 },
  { level: BARAEM, subject: AQEEDA, name: 'نعم الله', suggestedSessions: 8 },
  { level: BARAEM, subject: AQEEDA, name: 'المؤمن الصغير ١', suggestedSessions: 12 },
  { level: BARAEM, subject: HADITH, name: 'علمني رسول الله ١', suggestedSessions: 8 },
  { level: BARAEM, subject: TAFSEER, name: 'تفسير السور القصيرة ١', suggestedSessions: 8 },
  { level: BARAEM, subject: AQEEDA, name: 'أركان الإسلام للبراعم', suggestedSessions: 8 },

  { level: ASHBAL, subject: AQEEDA, name: 'أسماء الله الحسنى ٢', suggestedSessions: 8 },
  { level: ASHBAL, subject: SEERA, name: 'قصص الحيوان في القرآن ٢', suggestedSessions: 12 },
  { level: ASHBAL, subject: HADITH, name: 'علمني رسول الله ٢', suggestedSessions: 10 },
  { level: ASHBAL, subject: SEERA, name: 'السيرة المبسطة: مكة والمدينة', suggestedSessions: 16 },
  { level: ASHBAL, subject: FIQH, name: 'صغيري المصلي', suggestedSessions: 14 },
  { level: ASHBAL, subject: AKHLAQ, name: 'مكارم الأخلاق ١', suggestedSessions: 8 },
  { level: ASHBAL, subject: AQEEDA, name: 'أركان الإيمان للصغار', suggestedSessions: 12 },
  { level: ASHBAL, subject: TAFSEER, name: 'تفسير السور القصيرة ٢', suggestedSessions: 8 },
  { level: ASHBAL, subject: FIQH, name: 'صومي الأول', suggestedSessions: 4 },
  { level: ASHBAL, subject: AQEEDA, name: 'ربي الله: نعمه وحقه', suggestedSessions: 8 },
  { level: ASHBAL, subject: HADITH, name: 'أذكار المسلم الصغير', suggestedSessions: 8 },
  { level: ASHBAL, subject: AQEEDA, name: 'الحلال والحرام للصغار', suggestedSessions: 4 },

  { level: FITYAN, subject: AQEEDA, name: 'أركان الإيمان (تفصيلي)', suggestedSessions: 14 },
  { level: FITYAN, subject: SEERA, name: 'قصص الأنبياء ٢ وأخلاقهم', suggestedSessions: 10 },
  { level: FITYAN, subject: AKHLAQ, name: 'مكارم الأخلاق ٢', suggestedSessions: 8 },
  { level: FITYAN, subject: FIQH, name: 'الفقيه الصغير', suggestedSessions: 12 },
  { level: FITYAN, subject: AQEEDA, name: 'أسماء الله الحسنى ٣', suggestedSessions: 10 },
  { level: FITYAN, subject: HADITH, name: 'علمني رسول الله ٣', suggestedSessions: 8 },
  { level: FITYAN, subject: SEERA, name: 'السيرة النبوية: العهد المكي والمدني', suggestedSessions: 26 },
  { level: FITYAN, subject: TAFSEER, name: 'قصص سورة الكهف وهداياتها', suggestedSessions: 8 },
  { level: FITYAN, subject: HADITH, name: 'أذكار الصباح والمساء', suggestedSessions: 8 },
  { level: FITYAN, subject: SEERA, name: 'قصص الصحابة', suggestedSessions: 8 },
  { level: FITYAN, subject: DAWA, name: 'الداعية الصغير', suggestedSessions: 8 },
];

export const CATALOG_PROGRAMS: CatalogProgramEntry[] = [
  {
    name: 'القرآن الكريم',
    courses: [
      ...quran(MAHD, [['أُنس القرآن: سماع وترديد', TILAWA]]),
      ...quran(BARAEM, [
        ['التلقين وتصحيح النطق', TILAWA],
        ['حفظ قصار السور', HIFZ],
        ['قصة السورة ومعناها بالصور', TADABBUR],
      ]),
      ...quran(ASHBAL, [
        ['القاعدة النورانية والتلاوة الصحيحة', TILAWA],
        ['حفظ جزء عمّ وما بعده', HIFZ],
        ['معاني كلمات القرآن', TADABBUR],
      ]),
      ...quran(FITYAN, [
        ['تحفة الأطفال', TILAWA],
        ['الحفظ والمراجعة بخطة شخصية', HIFZ],
        ['تفسير قصار السور', TADABBUR],
      ]),
      ...quran(NASHIA, [
        ['إتقان التلاوة: تطبيق التحفة ومدخل الجزرية', TILAWA],
        ['الحفظ والمراجعة', HIFZ],
        ['تفسير جزء عمّ', TADABBUR],
      ]),
      ...quran(TALAEE, [
        ['المقدمة الجزرية', TILAWA],
        ['الحفظ والمراجعة', HIFZ],
        ['تفسير جزء تبارك', TADABBUR],
        ['مدخل إلى علوم القرآن', TADABBUR],
      ]),
      ...quran(SHABAB, [
        ['عرض التلاوة والتهيؤ للإجازة', TILAWA],
        ['إتمام الحفظ وتثبيته', HIFZ],
        ['التفسير والتدبر الموضوعي', TADABBUR],
        ['علوم القرآن وأصول التفسير', TADABBUR],
      ]),
      ...quran(KHIRRIJUN, [
        ['تصحيح التلاوة للكبار', TILAWA],
        ['المراجعة والتثبيت', HIFZ],
        ['تدبر سور كاملة والتفسير الموضوعي', TADABBUR],
      ]),
    ],
  },
  {
    name: 'العلوم الشرعية',
    courses: [
      ...SHARIA_WORKBOOK,
      // The site counts one more course for 6–8 than the workbook plan lists.
      ...site(ASHBAL, ['أركان الإسلام']),
      ...site(MAHD, ['ربي الله', 'آدابي الصغيرة']),
      ...site(NASHIA, [
        'التوحيد وحق الله على العباد',
        'أسماء الله الحسنى ٤ وآيات الله في الخلق',
        'أركان الإيمان: الأدلة ودفع الإشكالات',
        'وصايا لقمان وسورة يوسف',
        'جوامع الكلم',
        'أذكار اليوم والليلة',
        'فقه العبادات للناشئة',
        'أحكام البلوغ',
      ]),
      ...site(TALAEE, [
        'أصول الإيمان',
        'آيات الله في الآفاق والأنفس',
        'منهج أهل السنة والأديان والفرق',
        'مدخل أصول التفسير وآيات العقيدة',
        'الأربعون النووية ٢',
        'مدخل إلى علوم الحديث',
        'فقه العبادات',
        'فقه المعاملات للشباب',
      ]),
      ...site(SHABAB, [
        'العقيدة الواسطية',
        'منهج أهل السنة والتعامل مع المخالف',
        'الأديان والفرق والمذاهب المعاصرة',
        'أصول التفسير وتفسير سور مختارة',
        'أحاديث الأحكام والآداب',
        'علوم الحديث',
        'فقه العبادات بالدليل',
        'فقه المعاملات المالية',
      ]),
      ...site(KHIRRIJUN, [
        'أصول الإيمان وأسماء الله الحسنى',
        'التفسير الموضوعي للمثقف',
        'الأربعون النووية وكيف نفهم السنة',
        'فقه العبادات الميسر وفقه الأسرة',
        'فقه المال والمعاملات المعاصرة',
        'أصول الفقه الميسر والقواعد والمقاصد وأدب الخلاف',
        'السيرة وقصص الأنبياء: دروس وعبر',
        'التاريخ الإسلامي والحضارة',
      ]),
    ],
  },
  {
    name: 'المهارات والقيادة',
    courses: [
      ...site(MAHD, ['أكتشف خلق الله', 'أنا وأمي: الأمان والاستقلال', 'جسمي وسلامتي', 'أسرتي وأصحابي', 'كلماتي الأولى']),
      ...site(BARAEM, [
        'العالِم الصغير: ألاحظ وأقارن',
        'ألعاب الذكاء وحل المشكلات',
        'من أنا؟ هويتي',
        'أعتمد على نفسي',
        'أخطئ وأتعلم',
        'يومي ووقتي',
        'صحتي وسلامتي',
        'جسمي أمانة',
      ]),
      ...site(ASHBAL, [
        'أفكر وأرتّب',
        'المستكشف الصغير وحل المشكلات',
        'أنا أستطيع: الثقة والمحاولة',
        'أعتمد على نفسي وأتحمل مسؤوليتي',
        'أخطائي معلّمي',
        'أنجز وأثابر وأقرر',
        'يومي المنظم',
        'صحتي وسلامتي ٢',
      ]),
      ...site(FITYAN, [
        'الاستنتاج والتلخيص وتنظيم المعلومات',
        'حل المشكلات والإبداع',
        'أكتشف قوتي وطموحي',
        'الإرادة وضبط النفس',
        'أستقل وأتحمل وأبادر',
        'وقتي وقراراتي',
        'مصروفي: الادخار والكسب',
        'صحتي وسلامتي ٣',
      ]),
      ...site(NASHIA, [
        'التفكير الناقد والتحليلي',
        'حل المشكلات والإبداع',
        'البحث وجمع المعلومات',
        'الصحة النفسية والاتزان',
        'رؤيتي وأهدافي',
        'المسؤولية والاستقلال واتخاذ القرار',
        'إدارة الوقت والمال',
        'صحتي وسلامتي والإسعافات الأولية',
      ]),
      ...site(TALAEE, [
        'التفكير الناقد وأخطاء التفكير',
        'التفكير المنظومي والإبداعي وحل المشكلات',
        'مهارات التعلم والبحث',
        'الشخصية المتزنة',
        'أهدافي وإرادتي',
        'المسؤولية والقرار',
        'إدارة الوقت والمال',
        'الصحة والسلامة',
      ]),
      ...site(SHABAB, [
        'التفكير الناقد والمنظومي',
        'الإبداع وحل المشكلات',
        'مناهج المعرفة: العقل والنقل وتعليم التفكير',
        'الصحة النفسية والشخصية المتزنة',
        'إدارة الذات: الأهداف والإرادة والوقت',
        'المسؤولية والقرار والمبادرة',
        'الرشد المالي',
        'الصحة والسلامة',
      ]),
      ...site(KHIRRIJUN, [
        'التفكير الناقد والوعي الإعلامي',
        'الإبداع وحل المشكلات',
        'إدارة الذات والوقت والمال',
        'الصحة النفسية والاتزان',
        'القيادة والعمل التطوعي',
        'الحياة الزوجية',
        'التربية الوالدية',
        'البر وصلة الرحم والتعامل مع الناس',
      ]),
    ],
  },
];
