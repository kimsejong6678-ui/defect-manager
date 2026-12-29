/* 엑셀 내보내기: 회사 결함표 양식(assets/excel/defect_template.xlsm = 클로드\결함조사_기본틀.xlsm 사본)의
   '결함' 시트 3행부터 결함을 채워 xlsm 그대로(서식·목록·매크로 유지) 만든다. 사진은 '사진\사진번호.jpg' 로 함께 묶는다.
   엑셀 칸: A층 B위치 C No D부재 E유형및형상 F폭 G길이 H수량 I진행상황 J누수여부 K발생원인 L사진번호 M비고 N파일명 O폴더명
   - 층: 12F·12층·지상12층 → 12 (엑셀 표시 형식이 숫자 뒤에 F 를 붙임), B1·지하1층 → 'B1F' 글자, 옥탑·지붕층·RF 등 특수층은 글자 그대로
   - 비구조요소는 유형 앞에 구분(조적벽체 수직 균열), 진행상황 '보수' → '보수완료'(실제 사용 엑셀 표기)
   - 사진 없는 행: 사진번호 '-', 파일명 빈칸 / 폴더명은 비움(엑셀 사진 매크로가 고른 폴더\파일명.jpg 로 찾음)
   - No 는 앱 번호 그대로(위치도 마킹 번호와 1:1). */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var TEMPLATE = 'assets/excel/defect_template.xlsm';
  var XLSM = 'application/vnd.ms-excel.sheet.macroEnabled.12';
  var COLS = 'ABCDEFGHIJKLMNO'.split('');
  // 데이터 칸 서식 번호(양식 styles.xml 기준). 양식에는 예전 자료의 서식이 행마다 섞여 있어(폭 칸 일부가 정수 표시 등)
  // 실제 사용 엑셀의 칸별 서식으로 통일한다: A 'General\F'(숫자 뒤 F), C·N·O 색 칸, D~J 흰 칸, G '#,##0_ '
  var STYLE = { A: 3, B: 1, C: 4, D: 19, E: 19, F: 19, G: 20, H: 19, I: 19, J: 19, K: 1, L: 1, M: 1, N: 16, O: 17 };

  DM.excelFloor = function (f) {
    var s = String(f == null ? '' : f).trim(), m;
    if ((m = s.match(/^(?:지상\s*)?(\d+)\s*(F|층)?$/i))) return +m[1]; // 3 · 3F · 3층 · 지상3층 → 3 (엑셀에 '3F' 로 보임). 옥탑·지붕층·RF 등 특수층은 아래에서 글자 그대로
    if ((m = s.match(/^(B|지하)\s*(\d+)\s*(F|층)?$/i))) return 'B' + (+m[2]) + 'F'; // 지하 = B1F 글자 (2026-12-09 사용자, 예전엔 -1 → '-1F')
    return s;
  };
  function cellVal(v, empty) { // 숫자면 숫자, 아니면 글자, 비었으면 empty
    var s = String(v == null ? '' : v).trim();
    if (!s || s === '-') return empty;
    var n = s.replace(/,/g, '').replace(/\s*mm$/i, '');
    return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : s;
  }
  DM.excelRow = function (d) {
    var ty = String(d.typeShape || DM.combineTypeText(d)).trim();
    var sub = d.member === '비구조요소' && d.nonStructSub && d.nonStructSub !== '없음' ? d.nonStructSub : '';
    // 예전 행만 구분 이름을 앞에 붙인다 (새 규칙 typeVer 2 는 typeShape 에 이미 들어 있음 → 두 번 붙지 않게)
    if (sub && !(d.typeVer >= DM.TYPE_VER) && ty.indexOf(sub) !== 0) ty = sub + ' ' + ty;
    var pr = String(d.progress || '').trim() || '-';
    if (pr === '보수') pr = '보수완료';
    var pn = cellVal(d.photoNo, '');
    return [DM.excelFloor(d.floor), d.location || '-', Number(d.no) || 0, d.member || '', ty,
      cellVal(d.width, '-'), cellVal(d.length, '-'), cellVal(d.qty, 1), pr, d.leak || '-', d.cause || '',
      pn === '' ? '-' : pn, d.remark || '', pn, ''];
  };

  function esc(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function cellXml(ref, s, v) {
    if (v === '' || v == null) return '<c r="' + ref + '" s="' + s + '"/>';
    if (typeof v === 'number') return '<c r="' + ref + '" s="' + s + '"><v>' + v + '</v></c>';
    return '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
  }
  function colIdx(c) { var n = 0; for (var i = 0; i < c.length; i++) n = n * 26 + c.charCodeAt(i) - 64; return n; }
  function parseCells(inner) {
    var out = {}, re = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g, m;
    while ((m = re.exec(inner))) { var s = m[2].match(/\bs="(\d+)"/); out[m[1]] = { s: s ? s[1] : null, xml: m[0] }; }
    return out;
  }
  // '결함' 시트 XML 의 3행부터 rows 로 채운다(행 높이 등 행 속성과 A~O 밖의 셀(안내 글)은 양식 그대로)
  function fillSheet(xml, rows) {
    var a = xml.indexOf('<sheetData>'), b = xml.indexOf('</sheetData>');
    if (a < 0 || b < 0) throw new Error('엑셀 양식의 결함 시트를 읽지 못했습니다.');
    var body = xml.slice(a + 11, b), tpl = {}, maxT = 0;
    body.replace(/<row r="(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, function (m, r, attrs, inner) {
      tpl[+r] = { attrs: attrs, inner: inner || '' }; maxT = Math.max(maxT, +r); return m;
    });
    var proto = tpl[4] || tpl[3] || { attrs: ' spans="1:20" ht="15" customHeight="1"', inner: '' };
    var last = rows.length + 2, maxRow = Math.max(maxT, last), out = [];
    for (var r = 1; r <= maxRow; r++) {
      var t = tpl[r], data = r >= 3 ? rows[r - 3] : null;
      if (!data) { if (t) out.push('<row r="' + r + '"' + t.attrs + (t.inner ? '>' + t.inner + '</row>' : '/>')); continue; }
      var base = t || proto, cells = parseCells(base.inner);
      var cx = COLS.map(function (c, i) { return cellXml(c + r, STYLE[c], data[i]); }).join('');
      var rest = t ? Object.keys(cells).filter(function (c) { return colIdx(c) > 15; })
        .sort(function (x, y) { return colIdx(x) - colIdx(y); }).map(function (c) { return cells[c].xml; }).join('') : '';
      out.push('<row r="' + r + '"' + base.attrs.replace(/spans="[^"]*"/, 'spans="1:20"') + '>' + cx + rest + '</row>');
    }
    var head = xml.slice(0, a)
      .replace(/<dimension ref="[^"]*"\/>/, '<dimension ref="A1:T' + maxRow + '"/>')
      .replace(/ topLeftCell="[^"]*"/, ' topLeftCell="A3"')
      .replace(/<selection pane="bottomLeft"[^>]*\/>/, '<selection pane="bottomLeft" activeCell="A3" sqref="A3"/>');
    return head + '<sheetData>' + out.join('') + xml.slice(b);
  }

  var tplCache = null;
  function loadTemplate() {
    if (tplCache) return Promise.resolve(tplCache);
    return fetch(TEMPLATE).then(function (r) {
      if (!r.ok) throw new Error('엑셀 양식 파일을 찾지 못했습니다.');
      return r.arrayBuffer();
    }).then(function (buf) { tplCache = buf; return buf; });
  }
  /* 사진첩 시트 (2026-12-09 사용자: '지금 엑셀에서 쓰는 거랑 똑같은 양식'):
     엑셀 매크로 InsertPicture 와 같은 결과를 앱이 바로 만든다 — 숨은 '기본' 시트(sheet2.xml)의 A1:D3 칸(서식 번호 그대로)을
     한 줄에 2개(A~D, F~I)씩, 4행 간격으로 놓고 사진을 위 칸(합친 A~D)에 꽉 맞춰 늘려 넣는다(매크로처럼 비율 고정 안 함).
     가운데 줄 = 사진번호 · 위치('3F(천장)', 위치 '-' 면 층만), 아래 줄 = 내용(비구조요소면 유형만, 아니면 '부재 유형', 보수면 ' (보수완료)'). */
  function repairType(t, pr) {
    t = String(t == null ? '' : t).replace('(보수완료)', '').trim();
    if (/보수/.test(String(pr || '')) && t) t += ' (보수완료)';
    return t;
  }
  DM.albumItem = function (r) { // r = DM.excelRow 결과
    // 층: 3 → 3F, 지하(-1) → B1F (2026-12-09 사용자)
    var loc = (typeof r[0] === 'number' ? (r[0] < 0 ? 'B' + (-r[0]) : r[0]) + 'F' : String(r[0])) + (r[1] && r[1] !== '-' ? '(' + r[1] + ')' : '');
    var txt = r[3] === '비구조요소' ? repairType(r[4], r[8]) : r[3] + ' ' + repairType(r[4], r[8]);
    return { no: r[11], loc: loc, text: txt };
  };
  // 오른쪽 테두리: 양식은 사진 칸·내용 칸 오른쪽이 가는 선(가운데 줄만 중간 굵기)이라 들쭉날쭉 → 왼쪽처럼 모두 중간 굵기 (2026-12-09 사용자)
  // styles.xml 에 서식 2개를 더해(39·42 의 오른쪽만 medium) 그 번호를 돌려준다
  function albumStyles(xml) {
    var b = /<borders count="(\d+)">([\s\S]*?)<\/borders>/.exec(xml), c = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(xml);
    if (!b || !c) return { xml: xml, d1: 39, d3: 42 };
    var bs = b[2].match(/<border\/>|<border(?: [^>]*)?>[\s\S]*?<\/border>/g), xs = c[2].match(/<xf [^>]*\/>|<xf [^>]*>[\s\S]*?<\/xf>/g);
    if (!bs || !xs || bs.length !== +b[1] || xs.length !== +c[1] || !xs[39] || !xs[42]) return { xml: xml, d1: 39, d3: 42 };
    function medR(x) { return x.replace(/<right[^>]*\/>|<right[^>]*>[\s\S]*?<\/right>/, '<right style="medium"><color indexed="64"/></right>'); }
    function bid(x) { return +(/borderId="(\d+)"/.exec(x) || [0, 0])[1]; }
    var nb = bs.length, nx = xs.length;
    var nbs = bs.concat([medR(bs[bid(xs[39])]), medR(bs[bid(xs[42])])]);
    var nxs = xs.concat([xs[39].replace(/borderId="\d+"/, 'borderId="' + nb + '"'), xs[42].replace(/borderId="\d+"/, 'borderId="' + (nb + 1) + '"')]);
    xml = xml.replace(b[0], '<borders count="' + nbs.length + '">' + nbs.join('') + '</borders>').replace(c[0], '<cellXfs count="' + nxs.length + '">' + nxs.join('') + '</cellXfs>');
    return { xml: xml, d1: nx, d3: nx + 1 };
  }
  function albumSheetXml(baseXml, items, st) {
    var rows = [], merges = [], anchors = [];
    function c(ref, s, v) { return cellXml(ref, s, v); }
    for (var i = 0; i < items.length; i += 2) {
      var R = (i / 2) * 4 + 1, pair = [items[i], items[i + 1]], r1 = '', r2 = '', r3 = '';
      pair.forEach(function (it, k) {
        if (!it) return;
        var L = k ? 'FGHI' : 'ABCD';
        r1 += c(L[0] + R, 37, '') + c(L[1] + R, 38, '') + c(L[2] + R, 38, '') + c(L[3] + R, st.d1, '');
        r2 += c(L[0] + (R + 1), 8, '사진번호') + c(L[1] + (R + 1), 1, it.no) + c(L[2] + (R + 1), 10, '위치') + c(L[3] + (R + 1), 7, it.loc);
        r3 += c(L[0] + (R + 2), 9, '내용') + c(L[1] + (R + 2), 40, it.text) + c(L[2] + (R + 2), 41, '') + c(L[3] + (R + 2), st.d3, '');
        merges.push(L[0] + R + ':' + L[3] + R, L[1] + (R + 2) + ':' + L[3] + (R + 2));
        anchors.push({ col: k ? 5 : 0, row: R - 1, img: it.img });
      });
      rows.push('<row r="' + R + '" spans="1:9" ht="170.1" customHeight="1">' + r1 + '</row>',
        '<row r="' + (R + 1) + '" spans="1:9" ht="20.100000000000001" customHeight="1">' + r2 + '</row>',
        '<row r="' + (R + 2) + '" spans="1:9" ht="20.100000000000001" customHeight="1" thickBot="1">' + r3 + '</row>');
    }
    var last = Math.max(3, Math.ceil(items.length / 2) * 4 - 1);
    var xml = baseXml.replace(/<dimension ref="[^"]*"\/>/, '<dimension ref="A1:I' + last + '"/>')
      .replace(/<selection [^>]*\/>/, '<selection activeCell="A1" sqref="A1"/>')
      .replace(/<sheetData>[\s\S]*<\/sheetData>|<sheetData\/>/, '<sheetData>' + rows.join('') + '</sheetData>')
      .replace(/<mergeCells[\s\S]*?<\/mergeCells>/, merges.length ? '<mergeCells count="' + merges.length + '">' + merges.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join('') + '</mergeCells>' : '')
      .replace(/<\/worksheet>$/, '<drawing r:id="rId1"/></worksheet>');
    return { xml: xml, anchors: anchors, last: last };
  }
  function drawingXml(anchors) {
    // 매크로: 칸 왼쪽·위 + 1.3pt, 너비 = 합친 칸 - 2pt → 오른쪽 끝은 D(I) 칸 안 (D 너비 89.25pt - 1.3pt), 오른쪽 굵은 선을 덮지 않게
    var off = 16510, rightOff = Math.round((89.25 - 1.3) * 12700);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      anchors.map(function (a, i) {
        return '<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>' + a.col + '</xdr:col><xdr:colOff>' + off + '</xdr:colOff><xdr:row>' + a.row + '</xdr:row><xdr:rowOff>' + off + '</xdr:rowOff></xdr:from>' +
          '<xdr:to><xdr:col>' + (a.col + 3) + '</xdr:col><xdr:colOff>' + rightOff + '</xdr:colOff><xdr:row>' + (a.row + 1) + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>' +
          '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="' + (i + 2) + '" name="사진 ' + (i + 1) + '"/><xdr:cNvPicPr><a:picLocks noChangeAspect="0"/></xdr:cNvPicPr></xdr:nvPicPr>' +
          '<xdr:blipFill><a:blip r:embed="rId' + (i + 1) + '"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>' +
          '<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>';
      }).join('') + '</xdr:wsDr>';
  }
  function rels(list) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      list.map(function (r) { return '<Relationship Id="' + r[0] + '" Type="' + r[1] + '" Target="' + r[2] + '"/>'; }).join('') + '</Relationships>';
  }
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  // parts 에 '결함_사진' 시트 추가 (items: [{no, loc, text, img: Uint8Array(jpeg)}])
  function addAlbum(parts, items, dec, en) {
    if (!items || !items.length || !parts['xl/worksheets/sheet2.xml']) return;
    var st = albumStyles(dec.decode(parts['xl/styles.xml']));
    parts['xl/styles.xml'] = en.encode(st.xml);
    var A = albumSheetXml(dec.decode(parts['xl/worksheets/sheet2.xml']), items, st);
    var sn = 'xl/worksheets/sheet90.xml', dn = 'xl/drawings/drawing90.xml';
    parts[sn] = en.encode(A.xml);
    parts['xl/worksheets/_rels/sheet90.xml.rels'] = en.encode(rels([['rId1', REL + 'drawing', '../drawings/drawing90.xml']]));
    parts[dn] = en.encode(drawingXml(A.anchors));
    parts['xl/drawings/_rels/drawing90.xml.rels'] = en.encode(rels(A.anchors.map(function (a, i) { return ['rId' + (i + 1), REL + 'image', '../media/album' + (i + 1) + '.jpeg']; })));
    A.anchors.forEach(function (a, i) { parts['xl/media/album' + (i + 1) + '.jpeg'] = a.img; });
    var ct = dec.decode(parts['[Content_Types].xml']);
    if (!/Extension="jpeg"/.test(ct)) ct = ct.replace('<Default Extension="rels"', '<Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="rels"');
    ct = ct.replace('</Types>', '<Override PartName="/' + sn + '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/' + dn + '" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
    parts['[Content_Types].xml'] = en.encode(ct);
    var wr = 'xl/_rels/workbook.xml.rels';
    parts[wr] = en.encode(dec.decode(parts[wr]).replace('</Relationships>', '<Relationship Id="rId90" Type="' + REL + 'worksheet" Target="worksheets/sheet90.xml"/></Relationships>'));
    var wbn = 'xl/workbook.xml', wb = dec.decode(parts[wbn]);
    var idx = (wb.match(/<sheet /g) || []).length; // 기본 뒤 (매크로와 같은 자리)
    wb = wb.replace('</sheets>', '<sheet name="결함_사진" sheetId="90" r:id="rId90"/></sheets>')
      .replace('</definedNames>', '<definedName name="_xlnm.Print_Area" localSheetId="' + idx + '">결함_사진!$A$1:$I$' + A.last + '</definedName></definedNames>');
    parts[wbn] = en.encode(wb);
  }

  // rows(엑셀 행 배열) → xlsm Blob. album: 사진첩 항목(있으면 '결함_사진' 시트)
  DM.buildXlsm = function (rows, album) {
    return loadTemplate().then(DM.zip.read).then(function (parts) {
      var dec = new TextDecoder(), en = new TextEncoder();
      var sh = 'xl/worksheets/sheet1.xml', wbn = 'xl/workbook.xml';
      if (!parts[sh] || !parts[wbn]) throw new Error('엑셀 양식이 올바르지 않습니다.');
      parts[sh] = en.encode(fillSheet(dec.decode(parts[sh]), rows));
      var last = Math.max(3, rows.length + 2);
      parts[wbn] = en.encode(dec.decode(parts[wbn]).replace(/(<definedName name="_xlnm\.Print_Area"[^>]*>)[^<]*/, function (m, open) {
        return open + '결함!$A$1:$M$' + last;
      }));
      addAlbum(parts, album, dec, en);
      var w = DM.zip.writer();
      Object.keys(parts).forEach(function (n) { w.add(n, parts[n]); });
      return w.blob(XLSM);
    });
  };

  function safeName(s) { return String(s || '결함조사').replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || '결함조사'; }
  function sortedDefects() { return S.defects.slice().sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); }); }

  var README = [
    '결함조사 매니저 - 엑셀 내보내기',
    '',
    '1. 이 압축 파일을 PC 에서 풀어 주세요.',
    '2. 엑셀(xlsm)을 열고 위쪽 노란 줄의 [콘텐츠 사용]을 눌러 매크로를 켜세요.',
    '   - 빨간 줄 "보안 위험 - 매크로 차단" 이 뜨면: 엑셀을 닫고 파일 오른쪽 클릭 → 속성 → 아래쪽 [차단 해제] 체크 → 확인 뒤 다시 여세요.',
    '3. 사진첩은 "결함_사진" 시트에 이미 만들어져 있습니다(엑셀 [시트 사진] 매크로와 같은 양식). PDF 는 [PDF(사진)] 버튼.',
    '   다시 만들려면 결함 시트의 [전체 사진]/[시트 사진] 버튼을 누르고, 함께 들어 있는 "사진" 폴더를 고르세요.',
    '   사진 파일 이름 = 사진번호(파일명 칸)입니다.',
    '',
    'No 는 앱의 위치도 마킹 번호와 같습니다.',
  ].join('\r\n');

  /* 특이결함(18.26.0): ZIP 안 '특이결함' 폴더 = 특이결함_목록.csv(엑셀로 열림) + 녹음 파일(층_No번호_녹음1.webm …).
     결함 번호는 결함표·위치도와 같다. */
  function csvCell(v) { var s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function fileSafe(s) { return String(s || '').replace(/[\\/:*?"<>|\s]/g, '_'); }
  function addSpecial(w, base, list, lost, prog) {
    var sp = list.filter(DM.isSpecial);
    if (!sp.length) return Promise.resolve();
    var dir = base + '/특이결함/', lines = [['층', 'No', '위치', '부재', '유형 및 형상', '폭', '길이', '수량', '진행상황', '누수여부', '사진번호', '비고', '메모', '녹음 파일'].join(',')];
    return sp.reduce(function (pr, d) {
      var names = [];
      return pr.then(function () {
        return (d.audioIds || []).reduce(function (p2, aid, k) {
          return p2.then(function () { return DM.db.get('images', aid); }).then(function (r) {
            if (!r || !r.blob) return;
            var n = fileSafe(d.floor) + '_No' + d.no + '_녹음' + (k + 1) + '.' + DM.audio.ext(r.blob.type);
            w.add(dir + n, r.blob); names.push(n);
          });
        }, Promise.resolve());
      }).then(function () {
        var r = DM.excelRow(d);
        lines.push([d.floor, d.no, r[1], r[3], r[4], r[5], r[6], r[7], r[8], r[9], lost[d.id] ? '-' : r[11], r[12], d.memo || '', names.join(' / ')].map(csvCell).join(','));
      });
    }, Promise.resolve()).then(function () {
      prog('특이결함 ' + sp.length + '건 정리');
      w.add(dir + '특이결함_목록.csv', '﻿' + lines.join('\r\n'));
    });
  }

  /* 전경 사진(18.26.0): ZIP 안 '전경' 폴더 = 전경 이름.jpg (이름이 없으면 전경1.jpg) … + 전경_목록.csv. 번호는 결함 사진번호와 따로. */
  var DIRS8 = ['→ 오른쪽', '↘ 오른쪽 아래', '↓ 아래', '↙ 왼쪽 아래', '← 왼쪽', '↖ 왼쪽 위', '↑ 위', '↗ 오른쪽 위'];
  function dirName(a) { return DIRS8[Math.round((((a % 360) + 360) % 360) / 45) % 8] + ' (도면에서)'; }
  function addViews(w, base, prog) {
    var vs = DM.views ? DM.views.all() : [];
    if (!vs.length) return Promise.resolve();
    var dir = base + '/전경/', un = DM.views.uniqNames(vs), lines = [['번호', '전경 이름', '층', '찍은 방향', '메모', '사진 파일'].join(',')];
    // 사진 여러 장(18.33.0): 한 장이면 기계실.jpg, 여러 장이면 기계실_1.jpg, 기계실_2.jpg … / 목록은 사진 한 장에 한 줄
    return vs.reduce(function (pr, v) {
      var ids = DM.views.photos(v), names = [];
      return ids.reduce(function (p2, pid, i) {
        return p2.then(function () { return DM.photos.blob(pid); }).then(function (b) {
          if (!b) return;
          var name = fileSafe(un[v.id]) + (ids.length > 1 ? '_' + (i + 1) : '') + '.jpg';
          w.add(dir + name, b); names.push(name);
        });
      }, pr).then(function () {
        (names.length ? names : ['(사진 없음)']).forEach(function (name) {
          lines.push([v.no, un[v.id], v.floor, dirName(v.a), v.memo || '', name].map(csvCell).join(','));
        });
      });
    }, Promise.resolve()).then(function () {
      prog('전경 ' + vs.length + '곳 정리');
      w.add(dir + '전경_목록.csv', '﻿' + lines.join('\r\n'));
    });
  }

  // withPhotos: true → ZIP(엑셀 + 사진 폴더 + 특이결함 폴더), false → xlsm 하나. onProgress(text)
  DM.exportExcel = function (withPhotos, onProgress) {
    var p = S.project, list = sortedDefects(), base = safeName(p.name) + '_결함';
    var prog = onProgress || function () {};
    if (!withPhotos) {
      prog('엑셀 만드는 중…');
      return DM.buildXlsm(list.map(DM.excelRow)).then(function (xlsm) {
        return { blob: xlsm, name: base + '.xlsm', mime: XLSM, photos: 0, missing: 0 };
      });
    }
    // 사진을 먼저 읽는다: 사진 파일이 없는 행은 엑셀의 사진번호·파일명을 비운다
    // (엑셀 사진 매크로는 파일명 칸의 사진이 폴더에 없으면 멈추기 때문)
    var w = DM.zip.writer(), ph = list.filter(function (d) { return d.newPhotoId && d.photoNo; }), done = 0, lost = {}, pics = {};
    return ph.reduce(function (pr, d) {
      return pr.then(function () { return DM.photos.blob(d.newPhotoId); }).then(function (b) {
        if (b) { w.add(base + '/사진/' + d.photoNo + '.jpg', b); pics[d.id] = b; } else lost[d.id] = 1;
        done++; if (done % 5 === 0 || done === ph.length) prog('사진 묶는 중… ' + done + ' / ' + ph.length);
      });
    }, Promise.resolve()).then(function () {
      return addSpecial(w, base, list, lost, prog);
    }).then(function () {
      return addViews(w, base, prog);
    }).then(function () {
      prog('엑셀 만드는 중…');
      var rows = list.map(function (d) {
        var r = DM.excelRow(d);
        if (lost[d.id]) { r[11] = '-'; r[13] = ''; }
        return r;
      });
      // 사진첩 시트('결함_사진'): 엑셀 사진 매크로와 같은 양식으로 미리 만들어 둠
      var album = [];
      return list.reduce(function (pr, d, i) {
        return pr.then(function () {
          if (!pics[d.id]) return;
          return new Response(pics[d.id]).arrayBuffer().then(function (buf) { album.push(Object.assign(DM.albumItem(rows[i]), { img: new Uint8Array(buf) })); });
        });
      }, Promise.resolve()).then(function () { prog('엑셀 만드는 중… (사진첩 ' + album.length + '장)'); return DM.buildXlsm(rows, album); });
    }).then(function (xlsm) {
      w.add(base + '/' + base + '.xlsm', xlsm);
      w.add(base + '/읽어주세요.txt', '﻿' + README);
      prog('파일 마무리 중…');
      return w.blob('application/zip');
    }).then(function (b) {
      var missing = Object.keys(lost).length;
      return { blob: b, name: base + '.zip', mime: 'application/zip', photos: ph.length - missing, missing: missing };
    });
  };

  /* ---------- 저장·공유 ---------- */
  function nativeExport() {
    var C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform() || (C.getPlatform && C.getPlatform() !== 'android')) return null;
    return (C.Plugins && C.Plugins.FileExport) || (C.registerPlugin ? C.registerPlugin('FileExport') : null);
  }
  function blobB64(b) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); res(s.slice(s.indexOf(',') + 1)); };
      r.onerror = function () { rej(r.error || new Error('파일을 읽지 못했습니다.')); };
      r.readAsDataURL(b);
    });
  }
  /* 사진첩만 든 xlsm (PC 판 [사진첩 PDF]: 서버가 엑셀로 '결함_사진' 시트를 PDF 로). floors: 넣을 층 이름 목록(없으면 전체)
     → { blob, count }. 사진번호는 결함표와 같은 앱 사진번호. */
  DM.albumXlsm = function (floors, prog) {
    prog = prog || function () {};
    var all = sortedDefects(), list = floors ? all.filter(function (d) { return floors.indexOf(d.floor) >= 0; }) : all;
    var rows = list.map(DM.excelRow), album = [], ph = list.filter(function (d) { return d.newPhotoId && d.photoNo; }), done = 0;
    return list.reduce(function (pr, d, i) {
      return pr.then(function () {
        if (!d.newPhotoId || !d.photoNo) return;
        return DM.photos.blob(d.newPhotoId).then(function (b) {
          done++; if (done % 5 === 0 || done === ph.length) prog('사진 읽는 중… ' + done + ' / ' + ph.length);
          if (!b) return;
          return new Response(b).arrayBuffer().then(function (buf) { album.push(Object.assign(DM.albumItem(rows[i]), { img: new Uint8Array(buf) })); });
        });
      });
    }, Promise.resolve()).then(function () {
      if (!album.length) throw new Error('사진이 있는 결함이 없습니다. (현재 사진이 붙은 행만 사진첩에 들어갑니다)');
      prog('사진첩 엑셀 만드는 중… (' + album.length + '장)');
      return DM.buildXlsm(rows, album);
    }).then(function (blob) { return { blob: blob, count: album.length }; });
  };
  DM.safeName = safeName;

  // 안드로이드: 3MB 씩 앱 임시 폴더로 보낸 뒤(token) 저장/공유
  function toNative(P, out, prog) {
    if (out.token) return Promise.resolve(out.token);
    var CH = 3 * 1024 * 1024, size = out.blob.size;
    return P.begin({ name: out.name }).then(function (r) {
      var token = r.token, pos = 0;
      function next() {
        if (pos >= size) return Promise.resolve();
        var end = Math.min(size, pos + CH);
        return blobB64(out.blob.slice(pos, end)).then(function (data) { return P.append({ token: token, data: data }); })
          .then(function () { pos = end; prog('기기에 쓰는 중… ' + Math.round(pos / size * 100) + '%'); return next(); });
      }
      return next().then(function () { out.token = token; return token; });
    });
  }
  function saveOut(out, prog) {
    var P = nativeExport();
    if (P) return toNative(P, out, prog).then(function (t) { return P.save({ token: t, name: out.name, mime: out.mime }); })
      .then(function (r) { return '저장했습니다: ' + (r && r.path ? r.path : out.name); });
    var a = h('a', { href: URL.createObjectURL(out.blob), download: out.name, style: { display: 'none' } });
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
    return Promise.resolve('다운로드를 시작했습니다: ' + out.name);
  }
  function canWebShare(out) {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File([out.blob], out.name, { type: out.mime })] })); } catch (e) { return false; }
  }
  function shareOut(out, prog) {
    var P = nativeExport();
    if (P) return toNative(P, out, prog).then(function (t) { return P.share({ token: t, mime: out.mime, title: out.name }); }).then(function () { return ''; });
    return navigator.share({ files: [new File([out.blob], out.name, { type: out.mime })], title: out.name }).then(function () { return ''; }, function (e) {
      if (e && e.name === 'AbortError') return ''; throw e;
    });
  }

  // 다른 기능(백업)도 같은 저장·공유를 쓴다. out = { blob, name, mime }
  DM.fileOut = { save: saveOut, share: shareOut, canShare: canWebShare, native: function () { return !!nativeExport(); } };

  /* ---------- 내보내기 창 ---------- */
  DM.openExport = function () {
    if (!S.project) { ui.toast('열려 있는 프로젝트가 없습니다.'); return; }
    var list = sortedDefects(), photos = list.filter(function (d) { return d.newPhotoId; }).length, specials = list.filter(DM.isSpecial).length;
    var floors = {}; list.forEach(function (d) { floors[d.floor] = 1; });
    if (!list.length) { ui.toast('내보낼 결함이 없습니다.'); return; }
    var mode = 'zip', cache = {}, busy = false, sh, HS = S.settings.hwpx || {}; // 한글 파일: 표 제목은 다음에도 그대로 (2026-12-28)
    var hT = h('input', { class: 'inp', type: 'text', value: HS.title || '<표 2.7.9> 결함 현황표' });
    function hwpx(prog) { var o = { title: hT.value.trim() }; return S.saveSettings({ hwpx: { title: o.title } }).then(function () { return DM.hwpx.defects(o, prog); }); }
    var hBox = h('div', { class: 'exp-hwpx' }, h('label', { class: 'fld' }, h('span', null, '표 제목'), hT)); hBox.hidden = true;
    var status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    function opt(val, title, desc) {
      return h('label', { class: 'exp-opt' },
        h('input', { type: 'radio', name: 'expmode', value: val, checked: mode === val, onchange: function () { mode = val; hBox.hidden = mode !== 'hwpx'; } }),
        h('span', null, h('b', null, title), h('span', { class: 'sub' }, desc)));
    }
    var native = !!nativeExport();
    function run(action) {
      if (busy) return; busy = true; setBtns(true);
      var prog = function (t) { status.textContent = t; };
      var got = mode === 'hwpx' ? hwpx(prog) : cache[mode] ? Promise.resolve(cache[mode]) : DM.exportExcel(mode === 'zip', prog).then(function (o) { cache[mode] = o; return o; });
      got.then(function (out) {
        if (action === 'share' && !native && !canWebShare(out)) throw new Error('이 기기에서는 공유를 쓸 수 없습니다. [저장]을 눌러 주세요.');
        return (action === 'share' ? shareOut : saveOut)(out, prog).then(function (msg) {
          status.textContent = (out.missing ? '사진 ' + out.missing + '장을 찾지 못해 빠졌습니다. ' : '') + (msg || '공유 창을 열었습니다.') + ' (' + ui.fmtBytes(out.blob.size) + ')' + (out.long && out.long.length ? ' 글이 길어 줄이 높아진 결함: ' + out.long.slice(0, 5).join(', ') + (out.long.length > 5 ? ' 외 ' + (out.long.length - 5) + '건' : '') : '');
        });
      }).catch(function (e) { console.error(e); status.textContent = DM.describeError ? DM.describeError(e) : String(e && e.message || e); })
        .then(function () { busy = false; setBtns(false); });
    }
    var bSave = h('button', { class: 'btn primary grow', onclick: function () { run('save'); } }, native ? '다운로드 폴더에 저장' : '저장 (다운로드)');
    var bShare = h('button', { class: 'btn', onclick: function () { run('share'); } }, native ? '공유 (카톡·메일 등)' : '공유');
    function setBtns(dis) { bSave.disabled = dis; bShare.disabled = dis; }
    var body = h('div', { class: 'exp-body' },
      h('p', null, '결함 ' + list.length + '건 · 층 ' + Object.keys(floors).length + '개 · 현재 사진 ' + photos + '장' + (specials ? ' · ★ 특이결함 ' + specials + '건' : '')),
      specials ? h('p', { class: 'sub' }, 'ZIP 으로 내보내면 "특이결함" 폴더에 특이결함 목록(CSV, 메모 포함)과 녹음 파일이 따로 들어갑니다.') : null,
      DM.views && DM.views.all().length ? h('p', { class: 'sub' }, 'ZIP 으로 내보내면 "전경" 폴더에 전경 ' + DM.views.all().length + '곳의 사진 ' + DM.views.all().reduce(function (s, v) { return s + v.photoIds.length; }, 0) + '장(이름.jpg, 여러 장이면 이름_1.jpg …)과 목록(CSV)이 들어갑니다.') : null,
      h('p', { class: 'sub' }, '회사 결함표 양식(결함조사_기본틀.xlsm)에 채워 만듭니다. 서식·목록·매크로는 그대로이고, No 는 위치도 번호와 같습니다.'),
      opt('zip', '엑셀 + 사진 (ZIP)', '압축을 풀면 엑셀과 "사진" 폴더(사진번호.jpg)가 나옵니다. 엑셀의 사진 넣기 매크로에서 이 폴더를 고르면 사진첩이 만들어집니다.'),
      opt('xlsm', '엑셀만 (.xlsm)', '사진 없이 결함표만 빠르게 보냅니다.'),
      opt('hwpx', '결함 현황표 한글 파일 (.hwpx)', '정기안전점검 보고서와 같은 모양의 결함 현황표입니다. 표를 복사해 보고서에 붙여 넣으세요. 사진첩은 [엑셀 + 사진 (ZIP)] 의 엑셀에 있습니다.'), hBox,
      DM.dataExport ? h('p', { class: 'sub' }, '보고서 프로그램용 자료(결함·장비·수량선정 전부 + 사진)는 ', h('button', { type: 'button', class: 'btn small', onclick: function () { sh.close(); DM.dataExport.open(); } }, '데이터 내보내기 (JSON + 사진)')) : null, // 2026-12-21
      status);
    sh = ui.sheet('결함 내보내기', body, [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '닫기'), bShare, bSave]);
  };
})(window.DM = window.DM || {});
