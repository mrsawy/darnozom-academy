/**
 * Data read from the workbook «دورات الأكاديمية» (sheet «بيانات»): every live group with its teacher, weekly slots
 * and the students named in its title. One entry per group; a group that meets on several days lists every slot.
 * Generated once from the file; the seeder matches by name, so re-running adds nothing twice.
 */

export interface AcademyGroupRow {
  teacher: string;
  title: string;
  /** «السبت ٩ص» style, one per weekly meeting. */
  slots: string[];
  /** Students named in the title (given name, optionally with the father's name). Empty for groups that list none. */
  students: string[];
}

export const ACADEMY_GROUPS: AcademyGroupRow[] = [
  { teacher: "مي همام", title: "قرآن جزء عم - ماسة", slots: ["السبت ٩ص"], students: ["ماسة"] },
  { teacher: "مريم", title: "حمزة مصطفي - جزء عم", slots: ["السبت ٩:٣٠ص"], students: ["حمزة مصطفي"] },
  { teacher: "آيه زكي", title: "قرآن جزء عم - مالك اسلام", slots: ["السبت ١٠ص"], students: ["مالك اسلام"] },
  { teacher: "مريم", title: "صغيري المصلي", slots: ["السبت ١٠:٣٠ص"], students: [] },
  { teacher: "آيه زكي", title: "قرآن جزء قد سمع -حمزه", slots: ["السبت ١١ص","الاثنين ٨م"], students: ["حمزه"] },
  { teacher: "رُفيدة", title: "قرآن جزء عم - ريان", slots: ["السبت ١١ص","الأربعاء ٧م"], students: ["ريان"] },
  { teacher: "مريم", title: "قرآن - آدم محمد", slots: ["السبت ١٢م"], students: ["آدم محمد"] },
  { teacher: "هناء", title: "قرآن - نور الدين رامي", slots: ["السبت ١٢م"], students: ["نور الدين رامي"] },
  { teacher: "آيه زكي", title: "اركان الايمان", slots: ["السبت ١٢:٣٠م"], students: [] },
  { teacher: "اسراء مسعد", title: "قرآن - ايسل رامي", slots: ["السبت ١م"], students: ["ايسل رامي"] },
  { teacher: "جهاد منتصر", title: "قرآن جزء عم - فريدة/لمي", slots: ["السبت ١م"], students: ["فريدة","لمي"] },
  { teacher: "شروق", title: "قرآن جزء عم - نوح عوني", slots: ["السبت ١م"], students: ["نوح عوني"] },
  { teacher: "عائشة", title: "قرآن - لبني أحمد", slots: ["السبت ١م"], students: ["لبني أحمد"] },
  { teacher: "مريم", title: "قرآن جزء عم - سارة وردة", slots: ["السبت ١م"], students: ["سارة وردة"] },
  { teacher: "آيه زكي", title: "قرآن جزء عم - ابراهيم", slots: ["السبت ٢م","الخميس ٤م"], students: ["ابراهيم"] },
  { teacher: "اسراء مسعد", title: "مغامرات بندق في غابة الآداب", slots: ["السبت ٢م","الاثنين ٦م"], students: [] },
  { teacher: "مريم", title: "قرآن - مريم عبد الرحمن / اسامة", slots: ["السبت ٢م","الاثنين ٨م","الخميس ٨م"], students: ["مريم عبد الرحمن","اسامة"] },
  { teacher: "زينب", title: "قرآن - محمد طارق", slots: ["السبت ٢:٣٠م"], students: ["محمد طارق"] },
  { teacher: "عائشة", title: "قرآن - سارة أحمد", slots: ["السبت ٣م","الثلاثاء ٧:٣٠م"], students: ["سارة أحمد"] },
  { teacher: "زينب", title: "قرآن - حذيفة منصور", slots: ["السبت ٣:٣٠م","الثلاثاء ٤م"], students: ["حذيفة منصور"] },
  { teacher: "آيه زكي", title: "القائد الصغير مع القرآن", slots: ["السبت ٤م"], students: [] },
  { teacher: "إيثار", title: "قرآن - بيسان احمد", slots: ["السبت ٦م"], students: ["بيسان احمد"] },
  { teacher: "جهاد منتصر", title: "قرآن جزء تبارك - حبيبة", slots: ["السبت ٦م","الأربعاء ٧:٣٠م"], students: ["حبيبة"] },
  { teacher: "رُفيدة", title: "قرآن جزء عم - رقية", slots: ["السبت ٦م"], students: ["رقية"] },
  { teacher: "سلمي يسري", title: "قرآن - جني ابراهيم", slots: ["السبت ٦م"], students: ["جني ابراهيم"] },
  { teacher: "سمية", title: "قرآن جزء عم - مالك", slots: ["السبت ٦م","الخميس ٥م"], students: ["مالك"] },
  { teacher: "اسراء مسعد", title: "قرآن - مريم منصور", slots: ["السبت ٨م","الأربعاء ٨م"], students: ["مريم منصور"] },
  { teacher: "آيه زكي", title: "قرآن جزء قد سمع - حبيبة", slots: ["الأحد ١٢م","الثلاثاء ١٢م"], students: ["حبيبة"] },
  { teacher: "رُفيدة", title: "قرآن جزء عم - تاليا علي", slots: ["الأحد ٤م","الأربعاء ٤م"], students: ["تاليا علي"] },
  { teacher: "آيه فرج", title: "اركان الاسلام", slots: ["الأحد ٥م","الثلاثاء ٥:٣٠م"], students: [] },
  { teacher: "رُفيدة", title: "قرآن جزء عم - مليكة", slots: ["الأحد ٥م","الأربعاء ٥م"], students: ["مليكة"] },
  { teacher: "اسراء مسعد", title: "قرآن- رقية عبد الحميد", slots: ["الأحد ٧م","الثلاثاء ٨م"], students: ["رقية عبد الحميد"] },
  { teacher: "رُفيدة", title: "قرآن جزء عم - سالم", slots: ["الأحد ٨م","الأربعاء ٨م"], students: ["سالم"] },
  { teacher: "آيه زكي", title: "قرآن جزء عم - إياد", slots: ["الاثنين ٢:٣٠م","الخميس ٢:٣٠م"], students: ["إياد"] },
  { teacher: "آلاء ماضي", title: "قرآن جزء تبارك - زين", slots: ["الاثنين ١:٣٠م","الخميس ٢م"], students: ["زين"] },
  { teacher: "هناء", title: "قرآن - مليكة محمود", slots: ["الاثنين ٣م","الأربعاء ٣م"], students: ["مليكة محمود"] },
  { teacher: "مريم", title: "قرآن جزء عم - عاليا", slots: ["الاثنين ٤م","الخميس ٤م"], students: ["عاليا"] },
  { teacher: "جهاد منتصر", title: "قرآن جزء عم - تاليا", slots: ["الاثنين ٤:٣٠م","الأربعاء ٥م"], students: ["تاليا"] },
  { teacher: "سلمي يسري", title: "السيرة العهد المدني - سجي", slots: ["الاثنين ٤:٣٠م"], students: ["سجي"] },
  { teacher: "آيه زكي", title: "قرآن - يوسف علي", slots: ["الاثنين ٥م"], students: ["يوسف علي"] },
  { teacher: "ايمان زكي", title: "سيرة العهد المدني", slots: ["الاثنين ٥م"], students: [] },
  { teacher: "سمية", title: "قرآن جزء عم - أنس قيس", slots: ["الاثنين ٥م"], students: ["أنس قيس"] },
  { teacher: "عائشة", title: "ريم & جود - قرآن", slots: ["الاثنين ٥م"], students: ["ريم","جود"] },
  { teacher: "آيه زكي", title: "قرآن جزء عم - عبد الرحمن", slots: ["الاثنين ٧م","الأربعاء ٨م"], students: ["عبد الرحمن"] },
  { teacher: "اسراء مسعد", title: "صغيري المصلي", slots: ["الاثنين ٧م"], students: [] },
  { teacher: "مي سعيد", title: "قرآن جزء عم - يحيي", slots: ["الاثنين ٧:٣٠م","الجمعة ٢:٣٠م"], students: ["يحيي"] },
  { teacher: "آيه زكي", title: "صغيري المصلي فردى - حبيبة", slots: ["الثلاثاء ٢م"], students: ["حبيبة"] },
  { teacher: "شروق", title: "قرآن جزء عم - إمام", slots: ["الثلاثاء ٣:٣٠م"], students: ["إمام"] },
  { teacher: "هناء", title: "قرآن - نبيلة", slots: ["الثلاثاء ٤:٣٠م"], students: ["نبيلة"] },
  { teacher: "آيه زكي", title: "صغيري المصلي", slots: ["الثلاثاء ٥م"], students: [] },
  { teacher: "آيه زكي", title: "صغيري المصلي الراوند ال14", slots: ["الثلاثاء ٥م"], students: [] },
  { teacher: "زينب", title: "قرآن - مريم سامي", slots: ["الثلاثاء ٥م"], students: ["مريم سامي"] },
  { teacher: "سمية", title: "قرآن جزء عم - سليم", slots: ["الثلاثاء ٦م"], students: ["سليم"] },
  { teacher: "عائشة", title: "قرآن - سيف احمد", slots: ["الثلاثاء ٦م"], students: ["سيف احمد"] },
  { teacher: "شروق", title: "قرآن جزء عم - سادن/عمر", slots: ["الثلاثاء ٧م"], students: ["سادن","عمر"] },
  { teacher: "مي همام", title: "رقية محمد - جزء عم", slots: ["الثلاثاء ٧م"], students: ["رقية محمد"] },
  { teacher: "آيه زكي", title: "السيرة العهد المكي", slots: ["الأربعاء ٥م"], students: [] },
  { teacher: "عائشة", title: "قرآن - ادهم عمرو", slots: ["الأربعاء ٦م"], students: ["ادهم عمرو"] },
  { teacher: "اسراء ماجد", title: "احمد محمد صغيري فردي", slots: ["الأربعاء ١١م"], students: ["احمد محمد"] },
  { teacher: "آيه زكي", title: "قرآن جزء تبارك - يوسف", slots: ["الخميس ٥م"], students: ["يوسف"] },
  { teacher: "إيثار", title: "قرآن - يوسف محمد", slots: ["الخميس ٥م"], students: ["يوسف محمد"] },
  { teacher: "اسماء زكي", title: "مغامرات بندق في غابة الآداب", slots: ["الخميس ٥م"], students: [] },
  { teacher: "سلوي", title: "صغيري المصلي", slots: ["الخميس ٥م"], students: [] },
  { teacher: "اسراء مسعد", title: "قرآن - محمد محمود", slots: ["الخميس ٦م"], students: ["محمد محمود"] },
  { teacher: "إيثار", title: "قرآن جزء عم - مالك احمد", slots: ["الخميس ٧م"], students: ["مالك احمد"] },
  { teacher: "سلمي يسري", title: "السيرة العهد المكي", slots: ["الخميس ٧:٣٠م"], students: [] },
  { teacher: "ندي", title: "قرآن جزء عم - يحيي عبدالرحمن", slots: ["الجمعة ٩:٣٠ص"], students: ["يحيي عبدالرحمن"] },
  { teacher: "هناء", title: "قرآن - كارما", slots: ["الجمعة ١٠:٣٠ص"], students: ["كارما"] },
  { teacher: "زينب", title: "قرآن - سيف طارق", slots: ["الجمعة ١م"], students: ["سيف طارق"] },
  { teacher: "زينب", title: "قرآن - احمد وائل", slots: ["الجمعة ٣م"], students: ["احمد وائل"] },
  { teacher: "جهاد منتصر", title: "قرآن جزء عم - البراء", slots: ["الجمعة ٤م"], students: ["البراء"] },
  { teacher: "سمية", title: "قرآن - محمد كريم", slots: ["الجمعة ٤م"], students: ["محمد كريم"] },
];
