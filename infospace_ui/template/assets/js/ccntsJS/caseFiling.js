var currentCaseId = null;
var additionalSubjects = [];
var cfEmbed = false;
var cfEmbedFirId = null;
var cisfound = false;

var CASE_FIELDS = ['efilno', 'dateOfEfiling', 'filNo', 'filYear', 'dateOfFiling', 'dateOfScrutiny',
    'regNo', 'regYear', 'dtRegis', 'typeName', 'caseType', 'status', 'dateFirstList', 'dateNextList',
    'dateLastList', 'dateOfDecision', 'dateFilingDisp', 'dateFilingDispO', 'dispNature', 'courtNo',
    'policeStCode', 'subject', 'caseNo', 'mainCaseNo', 'mainMatterCino'];
var CASE_NUM = ['filNo', 'filYear', 'regNo', 'regYear', 'caseType', 'dispNature', 'courtNo', 'policeStCode', 'subject'];

$(document).ready(function () {
    initMasterSelects();
    initCascades();
    initCasePickers();
    if (new URLSearchParams(window.location.search).get('embed') !== '1') loadAppConfig();
    initDatePickers();
    wirePdpToggle();
    $('#cf_cino').keypress(function (e) { if (e.which === 13) searchCase(); });

    var qs = new URLSearchParams(window.location.search);
    if (qs.get('embed') === '1') {
        cfEmbed = true;
        $('body').addClass('cf-embed');
        $('#cf_cino').closest('.sticky-top').hide();
        var $navCol = $('#cf_nav').parent();
        $navCol.removeClass('col-lg-2').addClass('col-lg-12');
        $navCol.next('.col-lg-10').removeClass('col-lg-10').addClass('col-lg-12');
    }
    if (qs.get('readonly') === '1') {
        $('#cf_save_btn, #cf_save_top').hide();
    }
    var autoFir = qs.get('fir');
    var autoCino = qs.get('cino');
    if (autoFir) {
        cfEmbedFirId = parseInt(autoFir, 10);
        loadCaseByFir(cfEmbedFirId);
    } else if (autoCino) {
        $('#cf_cino').val(autoCino);
        searchCase(true);
    }
});

function loadCaseByFir(firId) {
    $('#cf_search_spinner').show();
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'json',
        url: '/api/digitization/digitizedEntryByFir',
        data: { firId: firId },
        success: function (res) {
            if (res.success && res.data) {
                clearAll(false);
                currentCaseId = res.data.id;
                $('#cf_cino').val(res.data.cino || '');
                populateAll(res.data.caseDetails);
                showStatusBadge(res.data.status);
                updateSaveButtons(true);
                toastr.success('Local record loaded');
            } else {
                toastr.info(res.error || 'No digitized case details found for this file.');
            }
            $('#cf_search_spinner').hide();
        },
        error: function (err) {
            console.error('loadCaseByFir error:', err);
            toastr.error('Load failed: ' + (err.statusText || 'unknown error'));
            $('#cf_search_spinner').hide();
        }
    });
}

function initDatePickers() {
    $(document).on('input', 'input[placeholder="YYYY-MM-DD"]', function () {
        var digits = this.value.replace(/\D/g, '').slice(0, 8);
        var out = digits.slice(0, 4);
        if (digits.length > 4) out += '-' + digits.slice(4, 6);
        if (digits.length > 6) out += '-' + digits.slice(6, 8);
        this.value = out;
    });
    $(document).on('blur', 'input[placeholder="YYYY-MM-DD"]', function () {
        var $el = $(this);
        $el.removeClass('is-invalid');
        if ($el.val() !== '' && !isValidYmd($el.val())) {
            $el.addClass('is-invalid');
            $el.val('');
            alert('Invalid date. Please enter a valid date in YYYY-MM-DD format.');
        }
    });
}

function isValidYmd(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return false;
    var year = parseInt(m[1], 10), month = parseInt(m[2], 10), day = parseInt(m[3], 10);
    if (year < 1900 || year > 2100) return false;
    if (month < 1 || month > 12) return false;
    var daysInMonth = [31, (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day >= 1 && day <= daysInMonth[month - 1];
}

/* ---------------- master dropdowns ---------------- */

function renderLabel(template, row) {
    return template.replace(/\{([^}]+)\}/g, function (m, key) { return row[key] !== undefined ? row[key] : ''; });
}

function currentCourtCode() {
    var qs = new URLSearchParams(window.location.search);
    var paramCode = String(qs.get('courtCode') || (qs.get('cino') || '').slice(0, 6)).trim().toUpperCase();
    if (paramCode) return paramCode;
    var sel = $('#cf_pick_establishment').val();
    if (sel) return sel;
    var cino = ($('#cf_cino').val() || '').trim().toUpperCase();
    if (cino.length >= 6) return cino.slice(0, 6);
    return '';
}

var masterRespCache = Object.create(null);
var masterPending = Object.create(null);

function fillMasterSelect($el, rows) {
    var valKey = $el.data('val');
    var labelTpl = String($el.data('label'));
    var current = $el.data('keep');
    $el.empty().append('<option value="">Select</option>');
    (rows || []).forEach(function (row) {
        $el.append('<option value="' + row[valKey] + '">' + renderLabel(labelTpl, row) + '</option>');
    });
    if (current !== undefined) { $el.val(current); $el.removeData('keep'); $el.trigger('change'); }
    else { $el.trigger('change.select2'); }
    reRenderLists();
    renderSubjectChips();
}

function loadSelect($el, params, done) {
    var master = $el.data('master');
    var query = Object.assign({}, params || {});
    var courtCode = currentCourtCode();
    if (courtCode) query.courtCode = courtCode;
    var cacheKey = master + '|' + courtCode + '|' + JSON.stringify(query);
    var apply = function (rows) { fillMasterSelect($el, rows); if (done) done(); };
    if (Object.prototype.hasOwnProperty.call(masterRespCache, cacheKey)) {
        apply(masterRespCache[cacheKey]);
        return;
    }
    if (masterPending[cacheKey]) {
        masterPending[cacheKey].push(apply);
        return;
    }
    masterPending[cacheKey] = [apply];
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'json',
        url: '/api/digitization/master/' + master,
        data: query,
        success: function (res) {
            var rows = (res && res.success && Array.isArray(res.data)) ? res.data : [];
            masterRespCache[cacheKey] = rows;
            masterPending[cacheKey].splice(0).forEach(function (cb) { cb(rows); });
            delete masterPending[cacheKey];
        },
        error: function (err) {
            console.error('master load failed:', master, err);
            masterPending[cacheKey].splice(0).forEach(function (cb) { cb(null); });
            delete masterPending[cacheKey];
        }
    });
}

function initMasterSelects() {
    $('select[data-master]').each(function () {
        loadSelect($(this));
    });
    refreshAdvocateSelects();
}

/* ---------------- courtcases picker (casetype -> year -> caseno -> cino) ---------------- */


var cfEstablishments = [];
var courtCasesData = [];
var establishmentCases = Object.create(null);

function fillSelect($el, options, placeholder) {
    $el.empty().append('<option value="">' + placeholder + '</option>');
    options.forEach(function (o) {
        $el.append($('<option>').val(o.value).text(o.label));
    });
    $el.val('').trigger('change.select2');
}

var courtCasesLoadId = 0;

function loadCourtCases(done) {
    var loadId = ++courtCasesLoadId;
    $('#cf_courtcases_loader').css('visibility', 'hidden');
    $('#cf_pick_casetype, #cf_pick_caseyear, #cf_pick_caseno').prop('disabled', false);
    var courtCode = $('#cf_pick_establishment').val();
    courtCasesData = [];
    fillSelect($('#cf_pick_casetype'), [], 'Select Case Type');
    fillSelect($('#cf_pick_caseyear'), [], 'Select Case Year');
    fillSelect($('#cf_pick_caseno'), [], 'Select Case No');
    if (!courtCode) return;
    function applyCases(rows) {
            if ($('#cf_pick_establishment').val() !== courtCode) return;
            courtCasesData = rows;
            var seen = {};
            var types = [];
            courtCasesData.forEach(function (row) {
                if (row.regcase_type == null) return;
                var key = String(row.regcase_type);
                if (seen[key]) return;
                seen[key] = true;
                types.push({ value: row.regcase_type, label: row.regcase_type_name || row.regcase_type });
            });
            types.sort(function (a, b) { return String(a.label).localeCompare(String(b.label)); });
            fillSelect($('#cf_pick_casetype'), types, 'Select Case Type');
            if (done) done();
    }
    if (Object.prototype.hasOwnProperty.call(establishmentCases, courtCode)) {
        applyCases(establishmentCases[courtCode]);
        return;
    }
    $('#cf_courtcases_loader').css('visibility', 'visible');
    $('#cf_pick_casetype, #cf_pick_caseyear, #cf_pick_caseno').prop('disabled', true);
    $.ajax({
        type: 'GET',
        dataType: 'json',
        url: '/api/digitization/master/courtcases',
        data: { courtCode: courtCode },
        success: function (res) {
            if (!res || !res.success || !Array.isArray(res.data)) {
                if ($('#cf_pick_establishment').val() === courtCode) toastr.error((res && res.error) || 'Unable to load establishment cases');
                return;
            }
            establishmentCases[courtCode] = res.data;
            applyCases(res.data);
        },
        error: function () {
            if ($('#cf_pick_establishment').val() === courtCode) toastr.error('Unable to load establishment cases. Please select the establishment again to retry.');
            if (done) done();
        },
        complete: function () {
            if (loadId !== courtCasesLoadId) return;
            $('#cf_courtcases_loader').css('visibility', 'hidden');
            $('#cf_pick_casetype, #cf_pick_caseyear, #cf_pick_caseno').prop('disabled', false);
        }
    });
}

function fillEstablishmentSelect() {
    fillSelect($('#cf_pick_establishment'), cfEstablishments.map(function (row) {
        return { value: row.courtCode, label: row.courtName };
    }), 'Select Establishment');
}

function initCasePickers() {
    fillEstablishmentSelect();
    [
        ['#cf_pick_establishment', 'Select Establishment'],
        ['#cf_pick_casetype', 'Select Case Type'],
        ['#cf_pick_caseyear', 'Select Case Year'],
        ['#cf_pick_caseno', 'Select Case No']
    ].forEach(function (picker) {
        $(picker[0]).select2({ placeholder: picker[1], allowClear: true, width: '100%' });
    });
    $('#cf_pick_establishment').on('change', function () {
        loadCourtCases();
        initMasterSelects();
    });
    $('#cf_pick_casetype').on('change', function () {
        var v = $(this).val();
        fillSelect($('#cf_pick_caseno'), [], 'Select Case No');
        var years = {};
        var ylist = [];
        if (v !== '') {
            courtCasesData.forEach(function (row) {
                if (String(row.regcase_type) !== String(v) || row.reg_year == null) return;
                var y = String(row.reg_year);
                if (!years[y]) { years[y] = true; ylist.push({ value: y, label: y }); }
            });
        }
        ylist.sort(function (a, b) { return b.value - a.value; });
        fillSelect($('#cf_pick_caseyear'), ylist, 'Select Year');
    });

    $('#cf_pick_caseyear').on('change', function () {
        var ct = $('#cf_pick_casetype').val();
        var y = $(this).val();
        var nos = [];
        if (ct !== '' && y !== '') {
            courtCasesData.forEach(function (row) {
                if (String(row.regcase_type) === String(ct) && String(row.reg_year) === String(y) && row.reg_no != null) {
                    nos.push({ value: row.reg_no, label: row.reg_no });
                }
            });
        }
        nos.sort(function (a, b) { return a.value - b.value; });
        fillSelect($('#cf_pick_caseno'), nos, 'Select Case No');
    });

    $('#cf_pick_caseno').on('change', function () {
        var ct = $('#cf_pick_casetype').val();
        var y = $('#cf_pick_caseyear').val();
        var no = $(this).val();
        if (ct === '' || y === '' || no === '') return;
        var hit = courtCasesData.filter(function (row) {
            return String(row.regcase_type) === String(ct) &&
                String(row.reg_year) === String(y) &&
                String(row.reg_no) === String(no);
        })[0];
        if (hit && hit.cino) {
            $('#cf_cino').val(hit.cino);
            searchCase();
        }
    });
}

function initCascades() {
    $('select[data-filter-from]').each(function () {
        var $target = $(this);
        $('#' + $target.data('filter-from')).on('change', function () {
            var filterKey = $target.data('filter-key');
            var params = {};
            params[filterKey] = $(this).val();
            $target.empty().append('<option value="">Select</option>');
            if (params[filterKey] !== '' && params[filterKey] !== null) {
                loadSelect($target, params);
            }
        });
    });
}

/* ---------------- fixed form helpers ---------------- */

function collectPrefix(prefix, fields, numFields, boolFields) {
    var obj = {};
    fields.forEach(function (f) {
        var el = document.getElementById(prefix + f);
        if (!el) return;
        if (boolFields && boolFields.indexOf(f) !== -1) {
            obj[f] = el.checked;
            return;
        }
        var raw = el.value;
        if (raw === '' || raw === undefined) {
            obj[f] = null;
        } else if (numFields && numFields.indexOf(f) !== -1) {
            obj[f] = parseInt(raw, 10);
        } else {
            obj[f] = raw;
        }
    });
    return obj;
}

function fillPrefix(prefix, fields, obj, boolFields) {
    obj = obj || {};
    fields.forEach(function (f) {
        var el = document.getElementById(prefix + f);
        if (!el) return;
        if (boolFields && boolFields.indexOf(f) !== -1) {
            el.checked = !!obj[f];
            return;
        }
        var val = obj[f];
        if (val !== null && val !== undefined && String(el.value) !== String(val)) {
            $(el).data('keep', val);
        }
        el.value = (val === null || val === undefined) ? '' : val;
    });
}

function hasAnyValue(prefix, fields, boolFields) {
    for (var i = 0; i < fields.length; i++) {
        var el = document.getElementById(prefix + fields[i]);
        if (!el) continue;
        if (boolFields && boolFields.indexOf(fields[i]) !== -1) {
            if (el.checked) return true;
        } else if (el.value && el.value !== '') {
            return true;
        }
    }
    return false;
}

/* ---------------- advocate master ---------------- */

var advocateCache = Object.create(null); // courtCode -> rows
var advocatePending = Object.create(null); // courtCode -> [callbacks]

function advField(row, keys) {
    for (var i = 0; i < keys.length; i++) {
        if (row && row[keys[i]] !== undefined && row[keys[i]] !== null && row[keys[i]] !== '') return row[keys[i]];
    }
    return '';
}
function advName(row) { return advField(row, ['adv_name', 'advname', 'name', 'advocate_name', 'advName']); }
function advCode(row) { return advField(row, ['adv_code', 'advcode', 'code', 'advCode', 'adv_code_no']); }
function advReg(row) { return advField(row, ['adv_reg', 'bar_reg_no', 'reg_no', 'regno', 'adv_bar_reg', 'barRegNo', 'advReg']); }

function loadAdvocateRows(done) {
    var courtCode = currentCourtCode();
    var key = courtCode || '';
    if (advocateCache[key]) { done(advocateCache[key]); return; }
    if (advocatePending[key]) { advocatePending[key].push(done); return; }
    advocatePending[key] = [done];
    $.ajax({
        type: 'GET',
        dataType: 'json',
        url: '/api/digitization/master/advocate',
        data: courtCode ? { courtCode: courtCode } : {},
        success: function (res) {
            var rows = (res && res.success && Array.isArray(res.data)) ? res.data : [];
            advocateCache[key] = rows;
            advocatePending[key].splice(0).forEach(function (cb) { cb(rows); });
            delete advocatePending[key];
        },
        error: function (err) {
            console.error('advocate master load failed:', err);
            advocatePending[key].splice(0).forEach(function (cb) { cb([]); });
            delete advocatePending[key];
        }
    });
}

function fillAdvocateOptions($sel, rows) {
    var current = $sel.val();
    $sel.empty().append('<option value="">Select Advocate</option>');
    (rows || []).forEach(function (r, i) {
        var label = advName(r) || ('Advocate ' + advCode(r));
        if (advReg(r)) label += ' (' + advReg(r) + ')';
        $sel.append('<option value="' + i + '">' + label + '</option>');
    });
    if (current) $sel.val(current);
}

function syncAdvPickSel($sel) {
    var target = $sel.data('target');
    if (!target) return;
    var courtCode = currentCourtCode() || '';
    var rows = advocateCache[courtCode] || [];
    var code = String($('#' + target + 'advCode').val() || '');
    var name = String($('#' + target + 'advName').val() || '');
    var idx = -1;
    rows.forEach(function (r, i) {
        if (idx !== -1) return;
        if (code && String(advCode(r)) === code) idx = i;
        else if (!code && name && String(advName(r)) === name) idx = i;
    });
    if (idx === -1 && (code || name)) {
        var reg = String($('#' + target + 'advReg').val() || '');
        var label = name || ('Advocate ' + code);
        if (reg) label += ' (' + reg + ')';
        $sel.find('option[value="manual"]').remove();
        $sel.append('<option value="manual">' + label + '</option>');
        $sel.val('manual');
        return;
    }
    $sel.find('option[value="manual"]').remove();
    $sel.val(idx >= 0 ? String(idx) : '');
}

function refreshAdvocateSelects() {
    loadAdvocateRows(function (rows) {
        $('.cf-adv-pick, select.adv-pick').each(function () {
            fillAdvocateOptions($(this), rows);
            syncAdvPickSel($(this));
        });
    });
}

$(document).on('change', '.cf-adv-pick, select.adv-pick', function () {
    var $sel = $(this);
    var idx = parseInt($sel.val(), 10);
    if (isNaN(idx)) return;
    var courtCode = currentCourtCode() || '';
    var rows = advocateCache[courtCode] || [];
    var r = rows[idx];
    if (!r) return;
    $sel.find('option[value="manual"]').remove();
    var target = $sel.data('target');
    if (target) {
        $('#' + target + 'advName').val(advName(r));
        $('#' + target + 'advCode').val(advCode(r));
        $('#' + target + 'advReg').val(advReg(r));
    } else {
        var $tr = $sel.closest('tr');
        $tr.find('.adv-name').val(advName(r));
        $tr.find('.adv-code').val(advCode(r));
        $tr.find('.adv-reg').val(advReg(r));
    }
});

/* ---------------- advocate mini-rows ---------------- */

function addAdvRow(tbodyId, data) {
    data = data || {};
    var row = '<tr' + (data.id ? ' data-adrid="' + data.id + '"' : '') + '>' +
        '<td><select class="form-control form-control-sm adv-pick"></select></td>' +
        '<td><input type="text" class="form-control form-control-sm adv-name" value="' + (data.name || '') + '"></td>' +
        '<td><input type="text" class="form-control form-control-sm adv-code" value="' + (data.code || '') + '"></td>' +
        '<td><input type="text" class="form-control form-control-sm adv-reg" value="' + (data.regNo || '') + '"></td>' +
        '<td><button type="button" class="btn btn-sm btn-danger" onclick="$(this).closest(\'tr\').remove()">x</button></td>' +
        '</tr>';
    $('#' + tbodyId).append(row);
    var courtCode = currentCourtCode() || '';
    fillAdvocateOptions($('#' + tbodyId + ' tr:last .adv-pick'), advocateCache[courtCode] || []);
}

function collectAdvRows(tbodyId) {
    var out = [];
    $('#' + tbodyId + ' tr').each(function () {
        var name = $(this).find('.adv-name').val();
        var code = $(this).find('.adv-code').val();
        var regNo = $(this).find('.adv-reg').val();
        var rid = parseInt($(this).attr('data-adrid'), 10);
        if (name || code || regNo) {
            var entry = { name: name || null, code: code ? parseInt(code, 10) : null, regNo: regNo || null };
            if (!isNaN(rid)) entry.id = rid;
            out.push(entry);
        }
    });
    return out;
}

function fillAdvRows(tbodyId, list) {
    $('#' + tbodyId).empty();
    (list || []).forEach(function (a) { addAdvRow(tbodyId, a); });
}

/* ---------------- generic list manager ---------------- */

function collectModalFlat(cfg) {
    var item = {};
    cfg.fields.forEach(function (f) {
        var el = document.getElementById(cfg.prefix + '_' + f);
        if (!el) return;
        if (cfg.num && cfg.num.indexOf(f) !== -1) {
            item[f] = el.value === '' ? null : parseInt(el.value, 10);
        } else if (cfg.bool && cfg.bool.indexOf(f) !== -1) {
            item[f] = el.checked;
        } else {
            item[f] = el.value === '' ? null : el.value;
        }
    });
    return item;
}

function fillModalFlat(cfg, item) {
    cfg.fields.forEach(function (f) {
        var el = document.getElementById(cfg.prefix + '_' + f);
        if (!el) return;
        var val = item ? item[f] : null;
        if (cfg.bool && cfg.bool.indexOf(f) !== -1) {
            el.checked = !!val;
        } else {
            if (val !== null && val !== undefined && String(el.value) !== String(val)) {
                $(el).data('keep', val);
            }
            el.value = (val === null || val === undefined) ? '' : val;
        }
    });
}

function stripRowMeta(row) {
    var out = {};
    Object.keys(row || {}).forEach(function (k) {
        if (['case_detail_id', 'createdAt', 'updatedAt'].indexOf(k) === -1) out[k] = row[k];
    });
    return out;
}

function makeListManager(cfg) {
    var items = [];

    function renderRows() {
        var html = '';
        items.forEach(function (item, i) {
            html += '<tr>';
            cfg.cols.forEach(function (col) {
                html += '<td>' + (col(item, i) === null || col(item, i) === undefined ? '' : col(item, i)) + '</td>';
            });
            html += '<td>' +
                '<a href="javascript:;" class="mr-5" title="Edit" onclick="LISTS.' + cfg.listKey + '.open(' + i + ')"><i class="flaticon-edit text-primary icon-nm"></i></a>' +
                '<a href="javascript:;" title="Delete" onclick="LISTS.' + cfg.listKey + '.remove(' + i + ')"><i class="flaticon-delete text-danger icon-nm"></i></a>' +
                '</td></tr>';
        });
        $('#' + cfg.tbodyId).html(html);
    }

    return {
        open: function (index) {
            var item = (index === undefined) ? {} : items[index];
            if (cfg.fill) { cfg.fill(item); } else { fillModalFlat(cfg, item); }
            $(cfg.modalId).find('.cf-adv-pick').each(function () { syncAdvPickSel($(this)); });
            $(cfg.modalId).data('edit-index', (index === undefined) ? -1 : index).modal('show');
        },
        save: function () {
            var flat = collectModalFlat(cfg);
            var item = cfg.build ? cfg.build(flat) : flat;
            if (cfg.validate && !cfg.validate(item)) return;
            var idx = $(cfg.modalId).data('edit-index');
            if (idx !== -1 && idx !== undefined && items[idx] && items[idx].id && !item.id) item.id = items[idx].id;
            if (idx === -1 || idx === undefined) { items.push(item); } else { items[idx] = item; }
            $(cfg.modalId).modal('hide');
            renderRows();
        },
        remove: function (i) {
            items.splice(i, 1);
            renderRows();
        },
        getItems: function () { return items.slice(); },
        setItems: function (arr, alreadyShaped) {
            items = (arr || []).map(alreadyShaped ? function (x) { return x; } : (cfg.unbuild || stripRowMeta));
            renderRows();
        },
        clear: function () { items = []; renderRows(); }
    };
}

/* ---------------- list configs ---------------- */

function masterLabel(selectId, val) {
    if (val === null || val === undefined || val === '') return '';
    var $opt = $('#' + selectId + ' option[value="' + val + '"]');
    return $opt.length ? $opt.text() : val;
}

function reRenderLists() {
    if (typeof LISTS === 'undefined') return;
    Object.keys(LISTS).forEach(function (k) {
        LISTS[k].setItems(LISTS[k].getItems(), true);
    });
}

function partyTypeLabel(v) {
    if (String(v) === '1') return 'Petitioner';
    if (String(v) === '2') return 'Respondent';
    return v || '';
}

var LISTS = {
    extraParties: makeListManager({
        listKey: 'extraParties', tbodyId: 'cf_ep_rows', modalId: '#extraPartyModal', prefix: 'cfm_ep',
        fields: ['partyType', 'partyNo', 'partyId', 'isPartyInPerson', 'firstName', 'lastName', 'rank', 'age',
            'dateOfBirth', 'gender', 'email', 'mobile', 'fullAddress', 'pincode', 'villageCode', 'talukaCode',
            'districtCode', 'stateId', 'orgName', 'orgType', 'advName', 'advCode', 'advReg', 'legalHeir',
            'isNameHidden', 'status'],
        num: ['partyType', 'partyNo', 'partyId', 'age', 'villageCode', 'talukaCode', 'districtCode', 'stateId', 'advCode'],
        bool: ['isPartyInPerson', 'isNameHidden'],
        build: function (f) {
            return {
                partyType: f.partyType, partyNo: f.partyNo, partyId: f.partyId, isPartyInPerson: f.isPartyInPerson,
                personalDetails: {
                    firstName: f.firstName, lastName: f.lastName, rank: f.rank, age: f.age,
                    dateOfBirth: f.dateOfBirth, gender: f.gender, email: f.email, mobile: f.mobile
                },
                address: {
                    fullAddress: f.fullAddress, pincode: f.pincode, villageCode: f.villageCode,
                    talukaCode: f.talukaCode, districtCode: f.districtCode, stateId: f.stateId
                },
                organizationDetails: { name: f.orgName, type: f.orgType },
                advocate: { name: f.advName, code: f.advCode, regNo: f.advReg },
                legalHeir: f.legalHeir, isNameHidden: f.isNameHidden, status: f.status || 'Y'
            };
        },
        fill: function (item) {
            var p = item.personalDetails || {};
            var a = item.address || {};
            var o = item.organizationDetails || {};
            var adv = item.advocate || {};
            var flat = {
                partyType: item.partyType, partyNo: item.partyNo, partyId: item.partyId,
                isPartyInPerson: item.isPartyInPerson,
                firstName: p.firstName, lastName: p.lastName, rank: p.rank, age: p.age,
                dateOfBirth: p.dateOfBirth, gender: p.gender, email: p.email, mobile: p.mobile,
                fullAddress: a.fullAddress, pincode: a.pincode, villageCode: a.villageCode,
                talukaCode: a.talukaCode, districtCode: a.districtCode, stateId: a.stateId,
                orgName: o.name, orgType: o.type,
                advName: adv.name, advCode: adv.code, advReg: adv.regNo,
                legalHeir: item.legalHeir, isNameHidden: item.isNameHidden, status: item.status || 'Y'
            };
            fillModalFlat(LISTS_CONFIG_EXTRA_FLAT, flat);
        },
        unbuild: function (row) {
            return {
                partyType: row.partyType, partyNo: row.partyNo, partyId: row.partyId, isPartyInPerson: row.isPartyInPerson,
                personalDetails: {
                    firstName: row.firstName, lastName: row.lastName, rank: row.rank, age: row.age,
                    dateOfBirth: row.dateOfBirth, gender: row.gender, email: row.email, mobile: row.mobile
                },
                address: {
                    fullAddress: row.fullAddress, pincode: row.pincode, villageCode: row.villageCode,
                    talukaCode: row.talukaCode, districtCode: row.districtCode, stateId: row.stateId
                },
                organizationDetails: { name: row.orgName, type: row.orgType },
                advocate: { name: row.advName, code: row.advCode, regNo: row.advReg },
                legalHeir: row.legalHeir, isNameHidden: row.isNameHidden, status: row.status || 'Y'
            };
        },
        cols: [
            function (it) { return it.partyNo; },
            function (it) { return partyTypeLabel(it.partyType); },
            function (it) { var p = it.personalDetails || {}; return ((p.firstName || '') + ' ' + (p.lastName || '')).trim(); },
            function (it) { return (it.personalDetails || {}).mobile; },
            function (it) { return it.status; }
        ]
    }),

    additionalAdvocates: makeListManager({
        listKey: 'additionalAdvocates', tbodyId: 'cf_aa_rows', modalId: '#additionalAdvocateModal', prefix: 'cfm_aa',
        fields: ['partyNo', 'partyId', 'partyType'],
        num: ['partyNo', 'partyId', 'partyType'],
        build: function (f) {
            return { partyNo: f.partyNo, partyId: f.partyId, partyType: f.partyType, advocates: collectAdvRows('cfm_aa_adv_rows') };
        },
        fill: function (item) {
            fillModalFlat({ prefix: 'cfm_aa', fields: ['partyNo', 'partyId', 'partyType'] }, item);
            fillAdvRows('cfm_aa_adv_rows', item ? item.advocates : []);
        },
        unbuild: function (row) { return row; },
        cols: [
            function (it) { return it.partyNo; },
            function (it) { return it.partyId; },
            function (it) { return partyTypeLabel(it.partyType); },
            function (it) { return (it.advocates || []).map(function (a) { return a.name; }).join(', '); }
        ]
    }),

    witnesses: makeListManager({
        listKey: 'witnesses', tbodyId: 'cf_wit_rows', modalId: '#witnessModal', prefix: 'cfm_wit',
        fields: ['partyNo', 'witnessNo', 'witnessFlag', 'benchWitnessType', 'benchWitnessNo', 'witnessName',
            'address', 'stateCode', 'districtCode', 'talukCode', 'villageCode', 'age', 'mobile', 'email',
            'fatherName', 'pincode', 'hideParty'],
        num: ['partyNo', 'witnessNo', 'witnessFlag', 'benchWitnessNo', 'stateCode', 'districtCode', 'talukCode', 'villageCode', 'age', 'pincode'],
        build: function (f) {
            f.advocates = collectAdvRows('cfm_wit_adv_rows');
            return f;
        },
        fill: function (item) {
            fillModalFlat(LISTS.witnesses._cfg, item);
            fillAdvRows('cfm_wit_adv_rows', item ? item.advocates : []);
        },
        cols: [
            function (it) { return it.witnessNo; },
            function (it) { return it.witnessFlag; },
            function (it) { return it.witnessName; },
            function (it) { return it.age; },
            function (it) { return it.mobile; }
        ]
    }),

    victims: makeListManager({
        listKey: 'victims', tbodyId: 'cf_vic_rows', modalId: '#victimModal', prefix: 'cfm_vic',
        fields: ['partyNo', 'victimName', 'address', 'districtCode', 'talukCode', 'villageCode', 'age',
            'mobile', 'email', 'pincode', 'hideParty'],
        num: ['partyNo', 'districtCode', 'talukCode', 'villageCode', 'age', 'pincode'],
        build: function (f) {
            f.advocates = collectAdvRows('cfm_vic_adv_rows');
            return f;
        },
        fill: function (item) {
            fillModalFlat({ prefix: 'cfm_vic', fields: ['partyNo', 'victimName', 'address', 'districtCode', 'talukCode', 'villageCode', 'age', 'mobile', 'email', 'pincode', 'hideParty'] }, item);
            fillAdvRows('cfm_vic_adv_rows', item ? item.advocates : []);
        },
        cols: [
            function (it) { return it.partyNo; },
            function (it) { return it.victimName; },
            function (it) { return it.age; },
            function (it) { return it.mobile; }
        ]
    }),

    acts: makeListManager({
        listKey: 'acts', tbodyId: 'cf_act_rows', modalId: '#actModal', prefix: 'cfm_act',
        fields: ['actcode', 'section'],
        num: ['actcode'],
        cols: [
            function (it) { return masterLabel('cfm_act_actcode', it.actcode); },
            function (it) { return it.section; }
        ]
    }),

    iaFilings: makeListManager({
        listKey: 'iaFilings', tbodyId: 'cf_ia_rows', modalId: '#iaModal', prefix: 'cfm_ia',
        fields: ['iaType', 'iaNumber', 'iaYear', 'iaNature', 'filingDate', 'applicantName', 'applicantAdvocate',
            'respondentName', 'respondentAdvocate', 'documentPath', 'status', 'dateOfDecision', 'nextdate'],
        num: ['iaType', 'iaYear', 'iaNature', 'applicantAdvocate', 'respondentAdvocate'],
        cols: [
            function (it) { return (it.iaNumber || '') + '/' + (it.iaYear || ''); },
            function (it) { return masterLabel('cfm_ia_iaType', it.iaType); },
            function (it) { return masterLabel('cfm_ia_iaNature', it.iaNature); },
            function (it) { return it.filingDate; },
            function (it) { return it.status; }
        ]
    }),

    caseHistories: makeListManager({
        listKey: 'caseHistories', tbodyId: 'cf_ch_rows', modalId: '#caseHistoryModal', prefix: 'cfm_ch',
        fields: ['courtNo', 'judgeCode', 'jocode', 'desgCode', 'hearingDate', 'nextdate', 'purposeCode',
            'businessOnDate', 'remarks', 'disposal', 'decisionDate', 'contestedUnContested', 'disposalNature',
            'dormantSineDie', 'admissionStageDisposed', 'witnessCount'],
        num: ['courtNo', 'judgeCode', 'desgCode', 'purposeCode', 'disposalNature', 'witnessCount'],
        build: function (f) {
            if (document.getElementById('cfm_ch_pdp_enable').checked) {
                f.postDisposalProceedings = collectModalFlat({
                    prefix: 'cfm_ch_pdp',
                    fields: ['orderRemark', 'nextDate', 'todaysDate', 'courtNo', 'judgeCode', 'jocode', 'desgCode'],
                    num: ['courtNo', 'judgeCode', 'desgCode']
                });
            } else {
                f.postDisposalProceedings = null;
            }
            return f;
        },
        fill: function (item) {
            fillModalFlat({ prefix: 'cfm_ch', fields: LISTS.caseHistories._cfgFields }, item);
            var pdp = item ? item.postDisposalProceedings : null;
            document.getElementById('cfm_ch_pdp_enable').checked = !!pdp;
            $('#cfm_ch_pdp_block').toggle(!!pdp);
            fillModalFlat({
                prefix: 'cfm_ch_pdp',
                fields: ['orderRemark', 'nextDate', 'todaysDate', 'courtNo', 'judgeCode', 'jocode', 'desgCode']
            }, pdp || {});
        },
        cols: [
            function (it) { return it.hearingDate; },
            function (it) { return it.nextdate; },
            function (it) { return masterLabel('cfm_ch_purposeCode', it.purposeCode); },
            function (it) { return it.disposal; },
            function (it) { return it.judgeCode; }
        ]
    }),

    iaHistories: makeListManager({
        listKey: 'iaHistories', tbodyId: 'cf_iah_rows', modalId: '#iaHistoryModal', prefix: 'cfm_iah',
        fields: ['courtNo', 'judgeCode', 'jocode', 'desgCode', 'iaNumber', 'hearingDate', 'nextdate',
            'purposeCode', 'businessOnDate', 'remarks', 'disposal', 'decisionDate', 'contestedUnContested',
            'disposalNature', 'dormantSineDie'],
        num: ['courtNo', 'judgeCode', 'desgCode', 'purposeCode', 'disposalNature'],
        cols: [
            function (it) { return it.iaNumber; },
            function (it) { return it.hearingDate; },
            function (it) { return it.nextdate; },
            function (it) { return it.disposal; }
        ]
    }),

    documents: makeListManager({
        listKey: 'documents', tbodyId: 'cf_doc_rows', modalId: '#documentModal', prefix: 'cfm_doc',
        fields: ['partyNo', 'partyType', 'documentType', 'documentName', 'documentTitle', 'description',
            'remarks', 'documentPath', 'advReg', 'advCode', 'filedDate', 'documentOrder', 'fileSize', 'fileExtension'],
        num: ['partyNo', 'documentType', 'advCode', 'documentOrder', 'fileSize'],
        cols: [
            function (it) { return it.documentOrder; },
            function (it) { return it.partyType; },
            function (it) { return it.documentName; },
            function (it) { return it.filedDate; },
            function (it) { return it.documentPath; }
        ]
    }),

    orderDetails: makeListManager({
        listKey: 'orderDetails', tbodyId: 'cf_ord_rows', modalId: '#orderModal', prefix: 'cfm_ord',
        fields: ['documentType', 'orderDate', 'documentPath', 'judgeCode', 'jocode', 'iaNumber', 'iaType'],
        num: ['documentType', 'judgeCode', 'iaType'],
        cols: [
            function (it) { return it.orderDate; },
            function (it) { return masterLabel('cfm_ord_documentType', it.documentType); },
            function (it) { return it.iaNumber; },
            function (it) { return it.documentPath; }
        ]
    })
};

var LISTS_CONFIG_EXTRA_FLAT = {
    prefix: 'cfm_ep',
    fields: ['partyType', 'partyNo', 'partyId', 'isPartyInPerson', 'firstName', 'lastName', 'rank', 'age',
        'dateOfBirth', 'gender', 'email', 'mobile', 'fullAddress', 'pincode', 'villageCode', 'talukaCode',
        'districtCode', 'stateId', 'orgName', 'orgType', 'advName', 'advCode', 'advReg', 'legalHeir',
        'isNameHidden', 'status'],
    bool: ['isPartyInPerson', 'isNameHidden']
};

LISTS.witnesses._cfg = { prefix: 'cfm_wit', fields: LISTS.witnesses ? [] : [] };
LISTS.witnesses._cfg.fields = ['partyNo', 'witnessNo', 'witnessFlag', 'benchWitnessType', 'benchWitnessNo',
    'witnessName', 'address', 'stateCode', 'districtCode', 'talukCode', 'villageCode', 'age', 'mobile',
    'email', 'fatherName', 'pincode', 'hideParty'];
LISTS.caseHistories._cfgFields = ['courtNo', 'judgeCode', 'jocode', 'desgCode', 'hearingDate', 'nextdate',
    'purposeCode', 'businessOnDate', 'remarks', 'disposal', 'decisionDate', 'contestedUnContested',
    'disposalNature', 'dormantSineDie', 'admissionStageDisposed', 'witnessCount'];

/* ---------------- additional subject chips ---------------- */

function addSubjectChip() {
    var code = $('#cf_as_input').val();
    if (!code) return;
    if (additionalSubjects.indexOf(code) !== -1) {
        toastr.warning('Subject already added');
        return;
    }
    additionalSubjects.push(code);
    renderSubjectChips();
    $('#cf_as_input').val('');
}

function renderSubjectChips() {
    var html = '';
    additionalSubjects.forEach(function (code, i) {
        var label = $('#cf_as_input option[value="' + code + '"]').text() || code;
        html += '<span class="label label-inline label-light-primary font-weight-bold mr-2 p-3">' + label +
            '<a href="javascript:void(0)" class="cf-chip-x" onclick="removeSubjectChip(' + i + ')">x</a></span>';
    });
    $('#cf_as_chips').html(html);
}

function removeSubjectChip(i) {
    additionalSubjects.splice(i, 1);
    renderSubjectChips();
}

/* ---------------- PDP toggle ---------------- */

function wirePdpToggle() {
    $(document).on('change', '#cfm_ch_pdp_enable', function () {
        $('#cfm_ch_pdp_block').toggle(this.checked);
    });
}

/* ---------------- fixed sections ---------------- */

var PET_FIELDS = ['name', 'address', 'mobileNumber', 'legalHeir', 'advName', 'advCode', 'advReg'];
var PET_BOOL = ['isPartyInPerson', 'isHidden'];
var RES_FIELDS = PET_FIELDS;
var OP_FIELDS = ['otherPartyId', 'otherPartyNo', 'orgId', 'partyName', 'address', 'age', 'mobile', 'email',
    'pincode', 'stateId', 'districtCode', 'talukCode', 'villageCode', 'hideParty', 'display'];
var OP_NUM = ['otherPartyId', 'otherPartyNo', 'orgId', 'age', 'pincode', 'stateId', 'districtCode', 'talukCode', 'villageCode'];
var CAV_FIELDS = ['caveatNumber', 'caveatfilNo', 'subject', 'dtRegis', 'dtFiling', 'caveatorName',
    'caveatorOrgName', 'caveateeeName', 'caveateeOrgName'];
var CAV_NUM = ['subject', 'caveatorOrgName', 'caveateeOrgName'];
var FACT_FIELDS = ['factOfCause', 'dateTimeOfFact', 'issueReportedAt'];
var COA_FIELDS = ['dateOfCause', 'state', 'district', 'taluka', 'village', 'policeStationCode'];
var COA_NUM = ['state', 'district', 'taluka', 'village', 'policeStationCode'];
var CRIME_FIELDS = ['crno', 'firNo', 'firTypeCode', 'firYear', 'firDate', 'policeStName', 'policeStCode',
    'state', 'district', 'taluka', 'investofficer', 'rank', 'occurrenceDatetime', 'placeOfOccurrence',
    'detailsOfIncident', 'dateOfFilingChargesheet', 'chargesheetReceivedDate', 'subsequentDocType',
    'subsequentDocReceivedDate'];
var CRIME_NUM = ['firTypeCode', 'firYear'];
var PP_FIELDS = ['complainantName', 'complainantAdvocate', 'accusedName', 'accusedAdvocate',
    'complainantOtherPresentee', 'accusedOtherPresentee'];
var TCD_FIELDS = ['caseType', 'caseTypeNo', 'caseNumber', 'caseYear', 'lcourtName', 'courtCode', 'lcnrNumber',
    'dateOfDecision', 'certifiedCopyAppliedDate', 'certifiedCopyReadyDate', 'certifiedCopyReceivedDate'];
var TCD_NUM = ['caseTypeNo', 'caseYear'];
var TD_FIELDS = ['mainCaseType', 'mainCaseNumber', 'mainCaseYear', 'transfereeCourtName', 'transfereeCourtCode',
    'transfereeCourtCnr', 'transfereeLastPosting', 'transferorCourtName', 'transferorCourtCode',
    'transferorCourtCnr', 'transferorLastPosting'];
var TD_NUM = ['mainCaseYear', 'transfereeCourtCode', 'transferorCourtCode'];

function buildParty(prefix) {
    var fields = PET_FIELDS.concat(PET_BOOL);
    var obj = collectPrefix(prefix, fields, ['advCode'], PET_BOOL);
    return {
        name: obj.name, address: obj.address, isPartyInPerson: obj.isPartyInPerson,
        mobileNumber: obj.mobileNumber, isHidden: obj.isHidden, legalHeir: obj.legalHeir,
        advocate: { name: obj.advName, code: obj.advCode, regNo: obj.advReg }
    };
}

function fillParty(prefix, item) {
    item = item || {};
    var adv = item.advocate || { name: item.advName, code: item.advCode, regNo: item.advReg };
    fillPrefix(prefix, PET_FIELDS.concat(PET_BOOL), {
        name: item.name, address: item.address, mobileNumber: item.mobileNumber,
        legalHeir: item.legalHeir, advName: adv.name, advCode: adv.code, advReg: adv.regNo,
        isPartyInPerson: item.isPartyInPerson, isHidden: item.isHidden
    }, PET_BOOL);
    var $advPick = $('#' + prefix + 'advSelect');
    if ($advPick.length) syncAdvPickSel($advPick);
}

/* ---------------- search / populate / save ---------------- */

function firstOrNull(v) {
    if (Array.isArray(v)) return v.length ? v[0] : null;
    return v || null;
}

function asArray(v) {
    if (Array.isArray(v)) return v;
    return v ? [v] : [];
}

function isFilled(v) {
    if (v === null || v === undefined || v === '') return false;
    if (typeof v === 'object') {
        return Object.keys(v).some(function (k) { return isFilled(v[k]); });
    }
    return true;
}

function nonEmptyItems(list) {
    return asArray(list).filter(function (it) {
        return Object.keys(it || {}).some(function (k) { return isFilled(it[k]); });
    });
}

function normalizeHistoryItem(it) {
    if (it.nextdate === undefined && it.nextDate !== undefined) it.nextdate = it.nextDate;
    if (it.contestedUnContested === undefined && it.contestedUncontested !== undefined) {
        it.contestedUnContested = it.contestedUncontested;
    }
    return it;
}

function trimDeep(v) {
    if (typeof v === 'string') return v.trim();
    if (Array.isArray(v)) return v.map(trimDeep);
    if (v && typeof v === 'object') {
        var out = {};
        Object.keys(v).forEach(function (k) { out[k] = trimDeep(v[k]); });
        return out;
    }
    return v;
}

function populateFromExternal(data) {
    data = trimDeep(data || {});
    cisfound = true;

    fillPrefix('cf_cd_', CASE_FIELDS, data.caseDetails || {});

    additionalSubjects = asArray(data.additionalSubjects).map(function (r) {
        var code = r.subjectcode !== undefined ? r.subjectcode
            : (r.subject_code !== undefined ? r.subject_code : r.subjectCode);
        return code === null || code === undefined ? null : String(code);
    }).filter(function (x) { return x !== null; });
    renderSubjectChips();

    var mains = data.mainparties || {};
    fillParty('cf_pet_', firstOrNull(mains.petitioner));
    fillParty('cf_res_', firstOrNull(mains.respondent));

    LISTS.extraParties.setItems(nonEmptyItems(data.extraParties), true);
    LISTS.additionalAdvocates.setItems(nonEmptyItems(data.additionalAdvocates));
    LISTS.witnesses.setItems(nonEmptyItems(data.witness));
    LISTS.victims.setItems(nonEmptyItems(data.victims));

    fillPrefix('cf_cav_', CAV_FIELDS, firstOrNull(nonEmptyItems(data.caveat)) || {});

    LISTS.acts.setItems(nonEmptyItems(data.act));

    fillPrefix('cf_fact_', FACT_FIELDS, firstOrNull(nonEmptyItems(data.factDetails)) || {});
    fillPrefix('cf_coa_', COA_FIELDS, firstOrNull(nonEmptyItems(data.causeofaction)) || {});
    fillPrefix('cf_crime_', CRIME_FIELDS, firstOrNull(nonEmptyItems(data.crimeDetails)) || {});

    LISTS.iaFilings.setItems(nonEmptyItems(data.iaFiling));
    LISTS.caseHistories.setItems(nonEmptyItems(data.caseHistory).map(normalizeHistoryItem));
    LISTS.iaHistories.setItems(nonEmptyItems(data.iaHistory).map(normalizeHistoryItem));

    fillPrefix('cf_pp_', PP_FIELDS, firstOrNull(nonEmptyItems(data.proceedingsPresence)) || {});

    LISTS.documents.setItems(nonEmptyItems(data.documents));
    LISTS.orderDetails.setItems(nonEmptyItems(data.orderDetails));

    fillPrefix('cf_tcd_', TCD_FIELDS, firstOrNull(nonEmptyItems(data.trialCourtDetails)) || {});
    fillPrefix('cf_td_', TD_FIELDS, firstOrNull(nonEmptyItems(data.transferDetails)) || {});

    var op = firstOrNull(nonEmptyItems(data.otherParties));
    if (op) {
        fillPrefix('cf_op_', OP_FIELDS, op);
        fillAdvRows('cf_op_adv_rows', op.advocates);
    } else {
        fillPrefix('cf_op_', OP_FIELDS, {});
        fillAdvRows('cf_op_adv_rows', []);
    }
}

function checkFirBundleNotice(cino) {
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'json',
        url: '/api/digitization/checkFirBundle',
        data: { cino: cino },
        success: function (res) {
            if (res.status && res.data && res.data.bundlenumber) {
                toastr.warning(cino + ' file already exists in batch ' + res.data.bundlenumber);
            }
        },
        error: function (err) { console.error('checkFirBundle error:', err); }
    });
}

var cfCourtCode = '';

function loadAppConfig() {
    $.ajax({
        type: 'GET',
        dataType: 'json',
        url: '/api/digitization/config',
        success: function (res) {
            if (res && res.success) {
                cfCourtCode = String(res.courtCode || '');
                cfEstablishments = Array.isArray(res.establishments) ? res.establishments : [];
                fillEstablishmentSelect();
                var targetCourt = currentCourtCode() || cfCourtCode;
                if (!$('#cf_pick_establishment').val() && cfEstablishments.some(function (row) { return row.courtCode === targetCourt; })) {
                    $('#cf_pick_establishment').val(targetCourt).trigger('change');
                }
            }
        },
        error: function (err) { console.error('appConfig load failed:', err); }
    });
}

function searchCase(forEdit) {
    var cino = $('#cf_cino').val().trim().toUpperCase();
    $('#cf_cino').val(cino);
    if (!cino) { toastr.warning('Enter CINO number'); return; }
    // if (cfCourtCode && cino.toUpperCase().indexOf(cfCourtCode.toUpperCase()) !== 0) {
    //     toastr.warning('Invalid establishment code in CINO');
    //     return;
    // }
    var cinoCourtCode = cino.slice(0, 6);
    if (cfEstablishments.length && !cfEstablishments.some(function (row) { return row.courtCode === cinoCourtCode; })) {
        toastr.warning('CINO ' + cino + ' belongs to establishment ' + cinoCourtCode + ', which is not configured. Search is allowed only for listed establishments.');
        return;
    }
    if (cfEstablishments.some(function (row) { return row.courtCode === cinoCourtCode; }) && $('#cf_pick_establishment').val() !== cinoCourtCode) {
        $('#cf_pick_establishment').val(cinoCourtCode).trigger('change');
    }
    $('#cf_search_spinner').show();
    //checkFirBundleNotice(cino);



    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'json',
        url: '/api/digitization/checkFirBundle',
        data: { cino: cino },
        success: function (res) {
            if (res.status && res.data && res.data.bundlenumber) {
                toastr.warning(cino + ' file already exists in batch ' + res.data.bundlenumber);
                clearAll(false);
                currentCaseId = null;
                $('#cf_search_spinner').hide();
            } else {
                $.ajax({
                    async: true,
                    type: 'GET',
                    dataType: 'json',
                    url: '/api/digitization/fetchCase',
                    data: { cino: cino, courtCode: cinoCourtCode },
                    success: function (ext) {
                        if (ext.success && ext.data && typeof ext.data === 'object') {
                            clearAll(false);
                            currentCaseId = null;
                            populateFromExternal(ext.data);
                            showStatusBadge((ext.data.caseDetails || {}).status || 'From CIS');
                            toastr.success('Case fetched from CIS. Review and Save All to digitize.');
                            cisfound=true;
                        } else {
                            clearAll(false);
                            currentCaseId = null;
                            if (ext.error) {
                                toastr.error(ext.error);
                            } else {
                                toastr.info('Record not found in  CIS. Fill in the tabs and Save All to create a new entry.');
                            }
                            cisfound=false;
                        }
                        $('#cf_search_spinner').hide();
                    },
                    error: function (err) {
                        console.error('searchCase error:', err);
                        var msg = (err.responseJSON && (err.responseJSON.error || err.responseJSON.message)) || err.statusText || 'unknown error';
                        toastr.error('Search failed: ' + msg);
                        $('#cf_search_spinner').hide();
                    }
                });
            }
        },
        error: function (err) {
             console.error('checkFirBundle error:', err);
            $('#cf_search_spinner').hide();
            }
    });


}

function updateSaveButtons(editing) {
    $('#cf_save_btn, #cf_save_top').text(editing ? 'Update' : 'Save File');
    $('#cf_reset_btn').text(editing ? 'Cancel' : 'Reset');
}

function showStatusBadge(status) {
    var badge = $('#cf_status_badge');
    if (!status) { badge.hide(); return; }
    var cls = status === 'Disposed' ? 'label-light-danger' : (status === 'Pending' ? 'label-light-warning' : 'label-light-info');
    badge.removeClass('label-light-info label-light-warning label-light-danger').addClass(cls)
        .text('Status: ' + status).show();
}

function populateAll(json) {
    json = json || {};
    fillPrefix('cf_cd_', CASE_FIELDS, json);

    additionalSubjects = (json.additional_subjects || []).map(function (r) { return String(r.subjectcode); });
    renderSubjectChips();

    var mains = json.main_parties || [];
    fillParty('cf_pet_', mains.filter(function (m) { return m.partytype === 1; })[0]);
    fillParty('cf_res_', mains.filter(function (m) { return m.partytype === 2; })[0]);

    LISTS.extraParties.setItems(json.extra_parties);

    var aa = {};
    (json.additional_advocates || []).forEach(function (r) {
        var key = r.partyNo + '_' + r.partyId + '_' + r.partyType;
        if (!aa[key]) aa[key] = { partyNo: r.partyNo, partyId: r.partyId, partyType: r.partyType, advocates: [] };
        aa[key].advocates.push({ id: r.id, name: r.advName, code: r.advCode, regNo: r.advReg });
    });
    LISTS.additionalAdvocates.setItems(Object.keys(aa).map(function (k) { return aa[k]; }));

    LISTS.witnesses.setItems(json.witnesses);
    LISTS.victims.setItems(json.victims);

    var cav = (json.caveats || [])[0];
    fillPrefix('cf_cav_', CAV_FIELDS, cav || {});

    LISTS.acts.setItems(json.case_acts);

    fillPrefix('cf_fact_', FACT_FIELDS, (json.fact_details || [])[0] || {});
    fillPrefix('cf_coa_', COA_FIELDS, (json.cause_of_actions || [])[0] || {});
    fillPrefix('cf_crime_', CRIME_FIELDS, (json.crime_details || [])[0] || {});

    LISTS.iaFilings.setItems(json.ia_filings);
    LISTS.caseHistories.setItems(json.case_histories);
    LISTS.iaHistories.setItems(json.ia_histories);

    fillPrefix('cf_pp_', PP_FIELDS, (json.proceedings_presences || [])[0] || {});

    LISTS.documents.setItems(json.case_documents);
    LISTS.orderDetails.setItems(json.order_details);

    fillPrefix('cf_tcd_', TCD_FIELDS, (json.trial_court_details || [])[0] || {});
    fillPrefix('cf_td_', TD_FIELDS, (json.transfer_details || [])[0] || {});

    var op = json.other_parties || [];
    var opRow = op[0] || null;
    if (opRow) {
        fillPrefix('cf_op_', OP_FIELDS, opRow);
        fillAdvRows('cf_op_adv_rows', opRow.advocates);
    } else {
        fillPrefix('cf_op_', OP_FIELDS, {});
        fillAdvRows('cf_op_adv_rows', []);
    }
}

function buildPayload() {
    var payload = {};

    var caseDetails = collectPrefix('cf_cd_', CASE_FIELDS, CASE_NUM);
    caseDetails.cino = $('#cf_cino').val().trim();
    caseDetails.cisfound = cisfound;
    caseDetails.est_code = $('#cf_pick_establishment').val()
        ? $('#cf_pick_establishment option:selected').text().replace(/[&/',]/g, ' ').replace(/\s+/g, ' ').trim()
        : null;
    payload.caseDetails = caseDetails;

    payload.additionalSubjects = additionalSubjects.map(function (code) {
        return { subjectcode: parseInt(code, 10) };
    });

    payload.mainparties = {
        petitioner: buildParty('cf_pet_'),
        respondent: buildParty('cf_res_')
    };

    payload.extraParties = LISTS.extraParties.getItems();
    payload.additionalAdvocates = LISTS.additionalAdvocates.getItems();
    payload.witnesses = LISTS.witnesses.getItems();
    payload.victims = LISTS.victims.getItems();

    if (hasAnyValue('cf_cav_', CAV_FIELDS.filter(function (f) { return ['caveatNumber', 'caveatorName'].indexOf(f) !== -1; }))) {
        payload.caveats = [collectPrefix('cf_cav_', CAV_FIELDS, CAV_NUM)];
    } else {
        payload.caveats = [];
    }

    payload.acts = LISTS.acts.getItems();

    if (hasAnyValue('cf_fact_', FACT_FIELDS)) payload.factDetail = collectPrefix('cf_fact_', FACT_FIELDS);
    if (hasAnyValue('cf_coa_', COA_FIELDS)) payload.causeofaction = collectPrefix('cf_coa_', COA_FIELDS, COA_NUM);
    if (hasAnyValue('cf_crime_', CRIME_FIELDS)) payload.crimeDetails = collectPrefix('cf_crime_', CRIME_FIELDS, CRIME_NUM);

    payload.iaFilings = LISTS.iaFilings.getItems();
    payload.caseHistories = LISTS.caseHistories.getItems();
    payload.iaHistories = LISTS.iaHistories.getItems();

    if (hasAnyValue('cf_pp_', PP_FIELDS)) payload.proceedingsPresence = collectPrefix('cf_pp_', PP_FIELDS);

    payload.documents = LISTS.documents.getItems();
    payload.orderDetails = LISTS.orderDetails.getItems();

    if (hasAnyValue('cf_tcd_', TCD_FIELDS)) payload.trialCourtDetail = collectPrefix('cf_tcd_', TCD_FIELDS, TCD_NUM);
    if (hasAnyValue('cf_td_', TD_FIELDS)) payload.transferDetail = collectPrefix('cf_td_', TD_FIELDS, TD_NUM);

    if (hasAnyValue('cf_op_', OP_FIELDS)) {
        var op = collectPrefix('cf_op_', OP_FIELDS, OP_NUM);
        op.advocates = collectAdvRows('cf_op_adv_rows');
        payload.otherParty = op;
    }

    return payload;
}

function saveAll(onDone) {
    var payload = buildPayload();
    if (!payload.caseDetails.cino) { toastr.warning('CINO is required'); if (onDone) onDone(false); return; }
    if (cfEmbed && !currentCaseId) { toastr.warning('Case not digitized yet — nothing to update.'); if (onDone) onDone(false); return; }
    var subjectVal = $('#cf_cd_subject').val();
    if (subjectVal === '' || subjectVal === null || subjectVal === undefined || subjectVal === 'null') {
        toastr.warning('Select subject!');
        $('a[href="#cf_tab_caseinfo"]').tab('show');
        $('#cf_cd_subject').focus();
        if (onDone) onDone(false);
        return;
    }

    if (!currentCaseId) {
        $('#cf_save_btn, #cf_save_top').prop('disabled', true);
        $.ajax({
            async: true,
            type: 'GET',
            dataType: 'json',
            url: '/api/digitization/checkFirBundle',
            data: { cino: payload.caseDetails.cino },
            success: function (res) {
                if (res.status && res.data && res.data.bundlenumber) {
                    toastr.warning(payload.caseDetails.cino + ' file already exists in batch ' + res.data.bundlenumber + '. A new file will be created for this CINO.');
                }
                doSave(payload, onDone);
            },
            error: function (err) {
                console.error('saveAll bundle check error:', err);
                doSave(payload, onDone);
            }
        });
        return;
    }

    doSave(payload, onDone);
}

function doSave(payload, onDone) {
    $('#cf_save_btn, #cf_save_top').prop('disabled', true);

    $.ajax({
        async: true,
        type: currentCaseId ? 'PUT' : 'POST',
        dataType: 'json',
        contentType: 'application/json',
        url: currentCaseId ? '/caseUpdate.dwf/' + currentCaseId : '/caseSave.dwf',
        data: JSON.stringify(payload),
        success: function (res) {
            if (res.status) {
                toastr.success(currentCaseId ? 'Case updated successfully.' : 'Case saved successfully.');
                if (cfEmbed) {
                    updateSaveButtons(true);
                    if (window.parent && typeof window.parent.refreshCaseRefs === 'function') {
                        try { window.parent.refreshCaseRefs(); } catch (e) { }
                    }
                } else {
                    cfLoadBatchFirs();
                    clearAll(true);
                }
                if (onDone) onDone(true);
            } else {
                toastr.error(res.error || 'Save failed');
                if (onDone) onDone(false);
            }
            $('#cf_save_btn, #cf_save_top').prop('disabled', false);
        },
        error: function (err) {
            console.error('saveAll error:', err);
            toastr.error('Save failed');
            $('#cf_save_btn, #cf_save_top').prop('disabled', false);
            if (onDone) onDone(false);
        }
    });
}

/* ---------------- reset ---------------- */

function clearAll(clearCino) {
    if (clearCino !== false) $('#cf_cino').val('');
    currentCaseId = null;
    cisfound = false;
    updateSaveButtons(false);
    showStatusBadge(null);
    fillPrefix('cf_cd_', CASE_FIELDS, {});
    additionalSubjects = [];
    renderSubjectChips();
    fillParty('cf_pet_', null);
    fillParty('cf_res_', null);
    fillPrefix('cf_op_', OP_FIELDS, {});
    fillAdvRows('cf_op_adv_rows', []);
    fillPrefix('cf_cav_', CAV_FIELDS, {});
    fillPrefix('cf_fact_', FACT_FIELDS, {});
    fillPrefix('cf_coa_', COA_FIELDS, {});
    fillPrefix('cf_crime_', CRIME_FIELDS, {});
    fillPrefix('cf_pp_', PP_FIELDS, {});
    fillPrefix('cf_tcd_', TCD_FIELDS, {});
    fillPrefix('cf_td_', TD_FIELDS, {});
    ['extraParties', 'additionalAdvocates', 'witnesses', 'victims', 'acts', 'iaFilings',
        'caseHistories', 'iaHistories', 'documents', 'orderDetails'].forEach(function (k) {
            LISTS[k].clear();
        });
}

function resetAll() {
    if (cfEmbed && cfEmbedFirId) {
        loadCaseByFir(cfEmbedFirId);
        toastr.info('Changes discarded. Reloaded from server.');
        return;
    }
    clearAll(true);
    toastr.info('Form cleared');
}

/* ================= master sync ================= */

function syncAllMasters() {
    var syncCourtCode = currentCourtCode();
    $('#cf_sync_btn').prop('disabled', true);
    $('#cf_sync_spinner').show();
    $.ajax({
        async: true,
        type: 'POST',
        dataType: 'json',
        url: '/api/digitization/master/sync',
        data: { courtCode: syncCourtCode },
        success: function (res) {
            if (res.status) {
                var total = res.results.length;
                var ok = total - res.failed;
                var counts = res.results
                    .filter(function (r) { return r.success; })
                    .map(function (r) { return r.master + ' (' + r.count + ')'; })
                    .join(', ');
                toastr.success('Masters synced: ' + ok + '/' + total + ' — ' + counts);
                res.results
                    .filter(function (r) { return !r.success; })
                    .forEach(function (r) { toastr.error('Sync failed: ' + r.master + ' — ' + r.error); });
                Object.keys(masterRespCache).forEach(function (key) {
                    if (key.indexOf('|' + syncCourtCode + '|') !== -1) delete masterRespCache[key];
                });
                initMasterSelects();
            } else {
                toastr.error(res.error || 'Master sync failed');
            }
            $('#cf_sync_btn').prop('disabled', false);
            $('#cf_sync_spinner').hide();
        },
        error: function (err) {
            console.error('syncAllMasters error:', err);
            toastr.error('Master sync failed');
            $('#cf_sync_btn').prop('disabled', false);
            $('#cf_sync_spinner').hide();
        }
    });
}

/* ================= batch section ================= */

var cfBatchDatatable = null;
var cfDeleteFirId = null;

function cfGetDate() {
    var dateObj = new Date();
    var month = String(dateObj.getMonth() + 1).padStart(2, '0');
    var day = String(dateObj.getDate()).padStart(2, '0');
    return day + "/" + month + "/" + dateObj.getFullYear();
}

function cfFormatDate(value, format) {
    if (typeof moment !== 'undefined' && value) {
        return moment.utc(value).format(format || "DD/MM/YYYY");
    }
    return value || '';
}

function cfToggleBatchButtons(count) {
    var disabled = !count || count === 0;
    $('#commitBatchButton').attr("disabled", disabled);
}

function cfRenderBatchTable(dataJSONArray) {
    dataJSONArray = dataJSONArray || [];
    $('#firCounts').html(dataJSONArray.length);
    cfToggleBatchButtons(dataJSONArray.length);
    if (cfBatchDatatable) {
        cfBatchDatatable.destroy();
        cfBatchDatatable = null;
    }
    cfBatchDatatable = $('#kt_datatable').KTDatatable({
        data: {
            type: 'local',
            source: dataJSONArray,
            pageSize: 10,
        },
        layout: {
            scroll: true,
            height: 450,
            footer: false,
        },
        sortable: false,
        pagination: true,
        search: {
            input: $('#kt_datatable_search_query'),
            key: 'generalSearch',
            placeholder: 'Search Case'
        },
        columns: [{
            field: 'crn',
            title: 'CNR',
            width: 125,
        }, {
            field: 'year',
            width: 140,
            title: 'CaseNo',
            template: function (row) {
                return row.casetype + "_" + row.caseno + "_" + row.year;
            }
        }, {
            field: 'Actions',
            title: 'Actions',
            sortable: false,
            width: 100,
            overflow: 'visible',
            autoHide: false,
            template: function (row) {
                return '<a onclick="cfEditFirFromTable(' + row.id + ', \'' + (row.crn || '') + '\')" href="javascript:;" class="editbtn btn btn-icon btn-light btn-hover-primary btn-sm" title="Edit"><i class="flaticon-edit text-primary icon-nm"></i></a>' +
                    '<a onclick="popupCFDelete(' + row.id + ', \'' + (row.crn || '') + '\')" href="javascript:;" class="deletebtn btn btn-icon btn-light btn-hover-primary btn-sm ml-4" title="Delete"><i class="flaticon-delete text-danger icon-nm"></i></a>';
            },
        }],
    });
}

function cfLoadBatchFirs() {
    if (cfEmbed) return;
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'json',
        url: '/FIRGetAll.dwf',
        success: function (res) {
            cfRenderBatchTable(res && res.status ? res.data : []);
        },
        error: function (err) {
            console.error('cfLoadBatchFirs error:', err);
            cfRenderBatchTable([]);
        }
    });
}

function cfEditFirFromTable(firId, crn) {
    if (!firId && !crn) { toastr.warning('No file reference found'); return; }
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'json',
        url: '/api/digitization/digitizedEntryByFir',
        data: { firId: firId },
        success: function (res) {
            if (res.success && res.data) {
                clearAll(false);
                currentCaseId = res.data.id;
                $('#cf_cino').val(res.data.cino || crn || '');
                var firCourtCode = String(res.data.cino || crn || '').trim().toUpperCase().slice(0, 6);
                if (cfEstablishments.some(function (row) { return row.courtCode === firCourtCode; }) && $('#cf_pick_establishment').val() !== firCourtCode) {
                    $('#cf_pick_establishment').val(firCourtCode).trigger('change');
                }
                populateAll(res.data.caseDetails);
                showStatusBadge(res.data.status);
                updateSaveButtons(true);
                toastr.success('File loaded for editing');
            } else {
                toastr.info('No digitized details found for this file');
            }
            $('html, body').animate({ scrollTop: 0 }, 300);
        },
        error: function (err) {
            console.error('cfEditFirFromTable error:', err);
            toastr.error('Failed to load file details');
        }
    });
}

function popupCFDelete(id, crn) {
    cfDeleteFirId = id;
    $('#ModalValue').text(crn || id);
    $('#deleteModal').modal('show');
}

function cfDeleteFir() {
    if (!cfDeleteFirId) return;
    $.ajax({
        async: true,
        type: 'DELETE',
        dataType: 'json',
        url: '/firDelete.dwf/' + cfDeleteFirId,
        success: function (res) {
            if (res && res.status) {
                toastr.success('File deleted successfully.');
                cfLoadBatchFirs();
            } else {
                toastr.error('Problem in deleting file!');
            }
        },
        error: function (err) {
            console.error('cfDeleteFir error:', err);
            toastr.error('Problem in deleting file!');
        }
    });
}

function cfCommitBatch() {
    var deliveryDate = $('#deliveryschedule').val();
    var department = $('#departmentsearch').val();
    if (!department) { toastr.warning('Select department'); return; }
    if (!deliveryDate) { toastr.warning('Select batch delivery date'); return; }

    var formdata = {
        departmentsearch: department,
        deliveryschedule: deliveryDate
    };

    $.ajax({
        async: true,
        type: 'PUT',
        dataType: 'json',
        contentType: 'application/json',
        url: '/batchCommitUpdate.dwf/',
        data: JSON.stringify(formdata),
        success: function (res) {
            if (res && res.data != null) {
                toastr.success('Batch committed successfully.');
                location.reload();
            } else {
                toastr.error('Problem in updating data.');
            }
        },
        error: function (err) {
            console.error('cfCommitBatch error:', err);
            toastr.error('Problem in updating data.');
        }
    });
}

function cfSubTableInit(e) {
    $('<div/>').attr('id', 'child_data_local_' + e.data.id).appendTo(e.detailCell).KTDatatable({
        data: {
            type: 'local',
            source: e.data.firs,
            pageSize: 5,
        },
        layout: {
            scroll: true,
            height: 300,
            footer: false,
        },
        sortable: false,
        columns: [{
            field: 'inwardstatus',
            title: 'Acceptance Status',
            template: function (row) {
                var status = {
                    0: { 'title': 'Pending', 'class': 'bg-warning-o-50 text-warning' },
                    1: { 'title': 'Accepted', 'class': 'text-green' },
                    2: { 'title': 'Rejected', 'class': 'bg-danger-o-50 text-danger' },
                };
                var s = status[row.inwardstatus] || status[0];
                return '<span class="label ' + s.class + ' label-inline font-weight-bold label-lg">' + s.title + '</span>';
            }
        }, {
            field: 'crn',
            title: 'CNR',
        }, {
            field: 'year',
            title: 'CaseNo',
            template: function (row) {
                return row.casetype + "_" + row.caseno + "_" + row.year;
            }
        }],
    });
}

function cfMakeBatchDatatable(elId, url) {
    var columns = [{
        field: 'id',
        title: '',
        sortable: false,
        width: 30,
        textAlign: 'center',
    }, {
        field: 'bundlenumber',
        title: 'Batch ID',
        width: 150,
    }, {
        field: 'Total Cases',
        title: 'Total Cases',
        sortable: false,
        width: 90,
        template: function (row) {
            return (row.firs || []).length;
        }
    }, {
        field: 'created_at_d2',
        title: 'Creation Date',
        width: 160,
        sortable: false,
        template: function (row) {
            if (typeof moment !== 'undefined') {
                return moment(row.created_at_d2).format("DD/MM/YYYY hh:mm A");
            }
            return row.created_at_d2 || '';
        }
    }, {
        field: 'deliveryschedule',
        title: 'Scheduled Delivery date',
        width: 150,
        template: function (row) {
            return cfFormatDate(row.deliveryschedule);
        }
    }];

    $('#' + elId).KTDatatable({
        data: {
            type: 'remote',
            source: {
                read: {
                    url: url,
                    method: 'GET',
                    map: function (raw) {
                        var dataSet = raw;
                        if (typeof raw.data !== 'undefined') {
                            dataSet = raw.data;
                        }
                        return dataSet;
                    },
                },
            },
            pageSize: 10,
            serverPaging: true,
            serverFiltering: false,
            serverSorting: true,
            saveState: false,
        },
        layout: {
            scroll: true,
            height: null,
            footer: false,
            icons: {
                rowDetail: {
                    expand: 'fa fa-minus',
                    collapse: 'fa fa-plus'
                }
            }
        },
        sortable: false,
        filterable: false,
        pagination: true,
        detail: {
            title: 'Load sub table',
            content: cfSubTableInit,
        },
        columns: columns,
    });
}

var cfDelayedDatatableInit = function () {
    if (cfEmbed) return;
    cfMakeBatchDatatable('kt_datatable_delayed', '/batchesfindAllbyCreatedby.dwf/1');
};
var cfPendingDatatableInit = function () {
    if (cfEmbed) return;
    cfMakeBatchDatatable('kt_datatable_pending', '/batchesfindAllbyCreatedby.dwf/2');
};
var cfDeliveredDatatableInit = function () {
    if (cfEmbed) return;
    cfMakeBatchDatatable('kt_datatable_delivered', '/batchesfindAllbyCreatedby.dwf/3');
};

function getdelayedBatch() {
    setTimeout(function () { cfDelayedDatatableInit(); }, 200);
}
function getpendingBatch() {
    setTimeout(function () { cfPendingDatatableInit(); }, 200);
}
function getdeliveryBatch() {
    setTimeout(function () { cfDeliveredDatatableInit(); }, 200);
}

jQuery(document).ready(function () {
    if ($.fn.datepicker) {
        $('#datePicker').datepicker({
            format: "dd/mm/yyyy",
            todayBtn: "linked",
            todayHighlight: true,
            autoclose: true
        });
    }
    $('#deliveryschedule').val(cfGetDate());
    cfLoadBatchFirs();
    getpendingBatch();
});
