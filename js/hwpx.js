/* 한글 파일(.hwpx) 만들기 — 보고서 모양의 표 (2026-12-28 사용자: "모든 조사자료의 내보내기 양식을 보고서 틀에 맞출 수 있어?" → "한글로 할 수 있어?")
   모양은 사용자가 준 정기안전점검 보고서에서 잰 값: A4 세로, 여백 좌우 15 · 위 20 · 아래 15 · 머리말/꼬리말 15mm, 나눔고딕 10pt(표 제목 11pt),
   머리글 굵게 #D9D9D9, 위·아래 선 0.5mm, 머리글 아래 겹선 0.7mm, 안쪽 0.12mm, 왼쪽·오른쪽 끝은 선 없음, 줄 간격 130%.
   hwpx = ZIP(압축 없이) + XML. 길이 단위 HWPUNIT = 1/7200 인치 (1mm = 283.465).
   DM.hwpx.build({ title, blocks }) → Promise<Blob>
     blocks: { table: { cols:[mm], rows:[{ h:mm, head:true?, cells:[칸] }] }, newPage:true? }
     칸 { c:열, rs, cs, t:글자(\n = 줄 나눔), b:굵게, big:11pt, sp:자간 %(fit 이 정함), al:'c'|'l'|'r', fill:'#D9D9D9', bd:[왼,오,위,아래], pad:mm, img:{ data:Uint8Array, w, h(픽셀) }, inset:그림 둘레 빈틈 mm }
     선: '' 없음 · 't' 0.12 · 'T' 0.5 · 'D' 겹선 0.7
   DM.hwpx.defects(opts, prog) → 결함 현황표만 (보고서에 복사해 붙이는 용도. 사진첩은 엑셀로 — 2026-12-28 사용자 "한글 하나 엑셀 하나가 나오면 돼") */
(function (DM) {
  'use strict';
  var S = DM.store, MIME = 'application/hwp+zip', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>', U = 'http://www.hancom.co.kr/hwpml/2011/';
  var NS = ' xmlns:ha="' + U + 'app" xmlns:hp="' + U + 'paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="' + U + 'section" xmlns:hc="' + U + 'core" xmlns:hh="' + U + 'head" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/"';
  function u(mm) { return Math.round(mm * 283.465); }
  function esc(s) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /* ---------- 문서 머리(글꼴 · 글자 · 문단 · 선) ---------- */
  var LINE = { '': ['NONE', '0.12 mm'], t: ['SOLID', '0.12 mm'], T: ['SOLID', '0.5 mm'], D: ['DOUBLE_SLIM', '0.7 mm'] };
  function borderXml(id, bd, fill) {
    var n = ['left', 'right', 'top', 'bottom'];
    return '<hh:borderFill id="' + id + '" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>' +
      n.map(function (k, i) { var l = LINE[bd[i] || '']; return '<hh:' + k + 'Border type="' + l[0] + '" width="' + l[1] + '" color="#000000"/>'; }).join('') +
      '<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>' + (fill ? '<hc:fillBrush><hc:winBrush faceColor="' + fill + '" hatchColor="#000000" alpha="0"/></hc:fillBrush>' : '') + '</hh:borderFill>';
  }
  var LG = ['hangul', 'latin', 'hanja', 'japanese', 'other', 'symbol', 'user'];
  function each(v) { return LG.map(function (l) { return ' ' + l + '="' + v + '"'; }).join(''); }
  function charXml(id, pt, bold, sp) {
    return '<hh:charPr id="' + id + '" height="' + pt * 100 + '" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2"><hh:fontRef' + each(0) + '/><hh:ratio' + each(100) + '/><hh:spacing' + each(sp || 0) + '/><hh:relSz' + each(100) + '/><hh:offset' + each(0) + '/>' + (bold ? '<hh:bold/>' : '') +
      '<hh:underline type="NONE" shape="SOLID" color="#000000"/><hh:strikeout shape="NONE" color="#000000"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#B2B2B2" offsetX="10" offsetY="10"/></hh:charPr>';
  }
  function paraXml(id, al, sp) {
    var z = function (k) { return '<hc:' + k + ' value="0" unit="HWPUNIT"/>'; };
    return '<hh:paraPr id="' + id + '" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0"><hh:align horizontal="' + al + '" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="BREAK_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:autoSpacing eAsianEng="0" eAsianNum="0"/>' +
      '<hh:margin>' + ['intent', 'left', 'right', 'prev', 'next'].map(z).join('') + '</hh:margin><hh:lineSpacing type="PERCENT" value="' + sp + '" unit="HWPUNIT"/><hh:border borderFillIDRef="2" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>';
  }
  function headerXml(fills, chars) {
    var font = function (l) { return '<hh:fontface lang="' + l + '" fontCnt="1"><hh:font id="0" face="나눔고딕" type="TTF" isEmbedded="0"><hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="0" armStyle="0" letterform="0" midline="0" xHeight="0"/></hh:font></hh:fontface>'; };
    return HEAD + '<hh:head' + NS + ' version="1.5" secCnt="1"><hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList><hh:fontfaces itemCnt="7">' + ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'].map(font).join('') + '</hh:fontfaces>' +
      '<hh:borderFills itemCnt="' + fills.length + '">' + fills.join('') + '</hh:borderFills><hh:charProperties itemCnt="' + chars.length + '">' + chars.join('') + '</hh:charProperties>' +
      '<hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties><hh:paraProperties itemCnt="4">' + paraXml(0, 'JUSTIFY', 130) + paraXml(1, 'CENTER', 130) + paraXml(2, 'JUSTIFY', 100) + paraXml(3, 'RIGHT', 130) + '</hh:paraProperties>' +
      '<hh:styles itemCnt="1"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/></hh:styles></hh:refList><hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument><hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption></hh:head>';
  }
  function secPr() {
    var note = function (k, len, pl, bt) { return '<hp:' + k + '><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="' + len + '" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="' + bt + '" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="' + pl + '" beneathText="0"/></hp:' + k + '>'; };
    return '<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="0" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>' +
      '<hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/>' +
      '<hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY"><hp:margin header="4252" footer="4252" gutter="0" left="4252" right="4252" top="5668" bottom="4252"/></hp:pagePr>' + note('footNotePr', -1, 'EACH_COLUMN', 283) + note('endNotePr', 14692344, 'END_OF_DOCUMENT', 0) +
      ['BOTH', 'EVEN', 'ODD'].map(function (t) { return '<hp:pageBorderFill type="' + t + '" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>'; }).join('') +
      '</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>';
  }

  /* ---------- 본문 ---------- */
  function build(doc) {
    var fills = [borderXml(1, ['', '', '', '']), borderXml(2, ['', '', '', ''])], seen = {}, imgs = [], id = 1000;
    var chars = [charXml(0, 10), charXml(1, 10, true), charXml(2, 11), charXml(3, 1)], cseen = {};
    function charId(sp) { if (cseen[sp] == null) { cseen[sp] = chars.length; chars.push(charXml(chars.length, 10, false, sp)); } return cseen[sp]; }
    function fillId(bd, fill) { var k = (bd || ['', '', '', '']).join('|') + (fill || ''); if (!seen[k]) { fills.push(borderXml(fills.length + 1, bd || [], fill)); seen[k] = fills.length; } return seen[k]; }
    function para(inner, pp, brk) { return '<hp:p id="0" paraPrIDRef="' + pp + '" styleIDRef="0" pageBreak="' + (brk ? 1 : 0) + '" columnBreak="0" merged="0">' + inner + '</hp:p>'; }
    function run(cp, x) { return '<hp:run charPrIDRef="' + cp + '">' + x + '</hp:run>'; }
    function pic(im, W, H) { // 가로 사진은 칸을 꽉 채우고 넘치는 쪽을 자름, 세로 사진은 자르지 않고 가운데
      var n = imgs.push(im), iw = im.w * 75, ih = im.h * 75, w = W, g = H, cl = 0, ct = 0, cr = iw, cb = ih;
      if (im.w >= im.h) { var k = Math.max(W / iw, H / ih), sw = W / k, sh = H / k; cl = Math.round((iw - sw) / 2); cr = iw - cl; ct = Math.round((ih - sh) / 2); cb = ih - ct; } else { var q = Math.min(W / iw, H / ih); w = Math.round(iw * q); g = Math.round(ih * q); }
      var one = function (k) { return '<hc:' + k + ' e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>'; };
      return '<hp:pic id="' + (++id) + '" zOrder="' + n + '" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="' + (++id) + '" reverse="0"><hp:offset x="0" y="0"/><hp:orgSz width="' + w + '" height="' + g + '"/><hp:curSz width="' + w + '" height="' + g + '"/><hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="' + (w >> 1) + '" centerY="' + (g >> 1) + '" rotateimage="1"/>' +
        '<hp:renderingInfo>' + one('transMatrix') + one('scaMatrix') + one('rotMatrix') + '</hp:renderingInfo><hc:img binaryItemIDRef="image' + n + '" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="' + w + '" y="0"/><hc:pt2 x="' + w + '" y="' + g + '"/><hc:pt3 x="0" y="' + g + '"/></hp:imgRect>' +
        '<hp:imgClip left="' + cl + '" right="' + cr + '" top="' + ct + '" bottom="' + cb + '"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="' + iw + '" dimheight="' + ih + '"/><hp:effects/><hp:sz width="' + w + '" widthRelTo="ABSOLUTE" height="' + g + '" heightRelTo="ABSOLUTE" protect="0"/>' +
        '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/></hp:pic>';
    }
    function table(t) {
      var cw = t.cols.map(u), H = t.rows.map(function (r) { return u(r.h); });
      var sum = function (a, i, n) { return a.slice(i, i + n).reduce(function (x, y) { return x + y; }, 0); };
      return '<hp:tbl id="' + (++id) + '" zOrder="' + id + '" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="' + (t.keep ? 'NONE' : 'TABLE') + '" repeatHeader="1" rowCnt="' + t.rows.length + '" colCnt="' + cw.length + '" cellSpacing="0" borderFillIDRef="2" noAdjust="1">' +
        '<hp:sz width="' + sum(cw, 0, cw.length) + '" widthRelTo="ABSOLUTE" height="' + sum(H, 0, H.length) + '" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="CENTER" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="141" right="141" top="141" bottom="141"/>' +
        t.rows.map(function (r, ri) {
          return '<hp:tr>' + r.cells.map(function (c) {
            var rs = c.rs || 1, cs = c.cs || 1, w = sum(cw, c.c, cs), g = sum(H, ri, rs), m = c.pad == null ? 141 : u(c.pad), pp = c.al === 'l' ? 0 : c.al === 'r' ? 3 : 1, gap = 2 * u(c.inset || 0), cp = c.sp ? charId(c.sp) : c.big ? 2 : c.b ? 1 : 0;
            var body = c.img ? para(run(0, pic(c.img, w - gap, g - gap)), 1) : String(c.t == null ? '' : c.t).split('\n').map(function (s) { return para(run(cp, s ? '<hp:t>' + esc(s) + '</hp:t>' : ''), pp); }).join('');
            return '<hp:tc name="" header="' + (r.head ? 1 : 0) + '" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="' + fillId(c.bd, c.fill) + '"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' + body + '</hp:subList>' +
              '<hp:cellAddr colAddr="' + c.c + '" rowAddr="' + ri + '"/><hp:cellSpan colSpan="' + cs + '" rowSpan="' + rs + '"/><hp:cellSz width="' + w + '" height="' + g + '"/><hp:cellMargin left="' + m + '" right="' + m + '" top="' + m + '" bottom="' + m + '"/></hp:tc>';
          }).join('') + '</hp:tr>';
        }).join('') + '</hp:tbl>';
    }
    var sec = doc.blocks.map(function (b, i) { return para(run(3, (i ? '' : secPr()) + table(b.table) + '<hp:t/>'), 2, i && b.newPage); }).join('');
    var w = DM.zip.writer(), now = new Date().toISOString().slice(0, 19) + 'Z';
    w.add('mimetype', MIME); // 반드시 맨 앞, 압축 없이
    w.add('version.xml', HEAD + '<hv:HCFVersion xmlns:hv="' + U + 'version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="Hancom Office Hangul" appVersion="12, 0, 0, 0 WIN32LEWindows_10"/>');
    w.add('Contents/header.xml', headerXml(fills, chars)); w.add('Contents/section0.xml', HEAD + '<hs:sec' + NS + '>' + sec + '</hs:sec>');
    imgs.forEach(function (im, i) { w.add('BinData/image' + (i + 1) + '.jpg', im.data); });
    w.add('settings.xml', HEAD + '<ha:HWPApplicationSetting xmlns:ha="' + U + 'app"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>');
    w.add('Contents/content.hpf', HEAD + '<opf:package' + NS + ' version="" unique-identifier="" id=""><opf:metadata><opf:title>' + esc(doc.title || '') + '</opf:title><opf:language>ko</opf:language><opf:meta name="CreatedDate" content="text">' + now + '</opf:meta></opf:metadata><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>' +
      imgs.map(function (_, i) { return '<opf:item id="image' + (i + 1) + '" href="BinData/image' + (i + 1) + '.jpg" media-type="image/jpg" isEmbeded="1"/>'; }).join('') + '<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>');
    w.add('META-INF/container.xml', HEAD + '<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>');
    w.add('META-INF/manifest.xml', HEAD + '<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>');
    return w.blob(MIME);
  }

  /* ---------- 보고서 글자 ---------- */
  function floorName(f) { // 3F → 지상 3층, B1F → 지하 1층, 옥탑·지붕층 등은 그대로
    var v = DM.excelFloor(f); if (typeof v === 'number') return '지상 ' + v + '층';
    var m = /^B(\d+)F$/.exec(v); return m ? '지하 ' + m[1] + '층' : String(v);
  }
  function size(v) { // 적은 그대로('2.0' 도 그대로), 정수만 쉼표
    var s = String(v == null ? '' : v).trim().replace(/\s*mm$/i, ''); if (!s) return '-';
    var n = s.replace(/,/g, ''); return /^\d{4,}(\.\d+)?$/.test(n) ? n.replace(/\d(?=(\d{3})+(\.|$))/g, '$&,') : s;
  }
  var cx = null;
  function lines(t, mm, sp) { // 칸 안에서 몇 줄이 되는지 어림
    cx = cx || document.createElement('canvas').getContext('2d'); cx.font = "100px 'NanumGothic','나눔고딕','Malgun Gothic',sans-serif";
    var W = function (w) { return cx.measureText(w).width / 100 * 3.528 * 1.03 + w.length * 0.03528 * (sp || 0); }; // 1.03 = 나눔고딕이 없는 기기의 글꼴 차이
    return String(t).split('\n').reduce(function (n, s) { // 한글처럼 띄어쓰기에서 줄을 바꾸고, 한 낱말이 칸보다 길면 글자에서
      var x = 0, k = 1; (s.match(/\S+\s*|\s+/g) || []).forEach(function (w) { var g = W(w.trim()); if (x && x + g > mm) { k++; x = 0; } if (g > mm) w.split('').forEach(function (c) { var q = W(c); if (x + q > mm && c !== ' ') { k++; x = 0; } x += q; }); else x += W(w); }); return n + k;
    }, 0);
  }

  /* 보고서 3개 모두 줄 10.2mm · 10pt · 많아야 두 줄 (2026-12-28 사용자 "셀 높이 전부 동일해야해", "자간은 3번정도 줄여도 되지만 글씨 크기는 유지해야해")
     두 줄(max)을 넘으면 자간만 -1 → -3% 로 줄인다. 그래도 넘치면 10pt 그대로 두고 그 줄만 늘어남(over = 넘친 줄 수, 저장할 때 알려 줌) */
  function fit(c, w, max) {
    for (var sp = 0; sp >= -3; sp--) { var n = lines(c.t, w - 1.2, sp); if (n <= max) break; }
    if (sp) c.sp = Math.max(sp, -3); c.over = Math.max(0, n - max); return c;
  }

  /* ---------- 결함 현황표 ---------- */
  var COLS = [12.8, 9.9, 10.1, 13.1, 31.2, 14.6, 14.6, 8.2, 11.6, 10.6, 30, 10], GRAY = '#D9D9D9', ROW = 10.2, PER = 20; // 한 쪽(표 하나)에 번호 20개까지 (2026-12-28 사용자, 보고서도 같음)
  function defectTable(list, title, hasPic) {
    var rows = [{ h: 6, head: true, cells: [{ c: 0, cs: 12, t: title, big: 1, al: 'l', bd: ['', '', '', 'T'] }] }], top = [], sub = [];
    ['층', '위치', 'NO.', '부재', '유형 및 형상', null, null, null, '진행\n상황', '누수\n여부', '발생원인', '사진\n번호'].forEach(function (n, i) { if (n) top.push({ c: i, rs: 2, t: n, b: 1, fill: GRAY, bd: [i ? 't' : '', i < 11 ? 't' : '', 'T', 'D'] }); });
    top.splice(5, 0, { c: 5, cs: 3, t: '현황(mm)', b: 1, fill: GRAY, bd: ['t', 't', 'T', 't'] });
    ['폭', '길이', '개소'].forEach(function (n, i) { sub.push({ c: 5 + i, t: n, b: 1, fill: GRAY, bd: ['t', 't', 't', 'D'] }); });
    rows.push({ h: 6, head: true, cells: top }, { h: 6, head: true, cells: sub });
    // 쪽 나누기: 번호 20개까지, 넘친 줄이 많아 쪽을 벗어나면 그 앞에서
    var open = null, long = [], n = 0, y = 0, body = list.map(function (d) {
      var r = DM.excelRow(d), v = [r[1], String(r[2]), r[3], r[4], size(d.width), size(d.length), String(r[7]), r[8] === '보수완료' ? '보수 완료' : r[8], r[9], r[10] || '-', hasPic(d) ? String(d.photoNo) : '-'];
      var cells = v.map(function (t, k) { return fit({ c: k + 1, t: t }, COLS[k + 1], 2); }), ov = Math.max.apply(null, cells.map(function (c) { return c.over; }));
      if (ov) long.push(floorName(d.floor) + ' No.' + r[2]);
      return { d: d, cells: cells, h: ROW + ov * 4.6 };
    });
    body.forEach(function (b) { if (n === PER || y + b.h > 214) { n = y = 0; } b.top = !n; n++; y += b.h; });
    body.forEach(function (b, i) {
      var d = b.d, fresh = b.top, end = !body[i + 1] || body[i + 1].top; // 쪽마다 맨 아래는 굵은 선
      b.cells.forEach(function (c, k) { c.bd = ['t', k < 10 ? 't' : '', fresh ? 'D' : 't', end ? 'T' : 't']; });
      if (!open || open.f !== d.floor || fresh) { open = { f: d.floor, cell: { c: 0, rs: 0, t: floorName(d.floor).replace(' ', '\n'), bd: ['', 't', fresh ? 'D' : 't', 't'] } }; b.cells.unshift(open.cell); }
      open.cell.rs++; if (end) open.cell.bd[3] = 'T';
      rows.push({ h: ROW, cells: b.cells });
    });
    rows.forEach(function (r) { var c = r.cells[0]; if (!r.head && c.c === 0) fit(c, COLS[0], c.rs * 2); });
    return { cols: COLS, rows: rows, long: long };
  }
  function sorted() { // 보고서 순서: 위층부터, 층 안에서는 앱 순서
    var fl = DM.floorsTopDown((S.project.floors || []).slice()), at = function (f) { var i = fl.indexOf(f); return i < 0 ? 999 : i; };
    return S.defects.slice().sort(function (a, b) { return at(a.floor) - at(b.floor) || (a.seq || 0) - (b.seq || 0); });
  }
  function defects(o, prog) {
    prog = prog || function () {}; o = o || {};
    // 사진 파일이 없는 결함은 엑셀처럼 사진번호를 비운다
    var list = sorted(), ph = list.filter(function (d) { return d.newPhotoId && d.photoNo; }), lost = {}, n = 0;
    prog('한글 파일 만드는 중…');
    return ph.reduce(function (pr, d) {
      return pr.then(function () { return DM.photos.blob(d.newPhotoId); }).then(function (b) { if (!b) { lost[d.id] = 1; n++; } });
    }, Promise.resolve()).then(function () {
      var t = defectTable(list, o.title || '<표 2.7.9> 결함 현황표', function (d) { return d.newPhotoId && d.photoNo && !lost[d.id]; });
      return build({ title: S.project.name + ' 결함 현황', blocks: [{ table: t }] }).then(function (b) { return { blob: b, name: DM.safeName(S.project.name) + '_결함현황표.hwpx', mime: MIME, missing: n, long: t.long }; });
    });
  }
  DM.hwpx = { build: build, defects: defects, defectTable: defectTable, floorName: floorName, size: size, fit: fit, MIME: MIME };
})(window.DM = window.DM || {});
