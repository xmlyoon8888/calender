/*!
 * week-picker.js — vanilla, zero-dependency ISO 8601 week picker
 * License: MIT
 *
 * Usage:
 *   <link rel="stylesheet" href="week-picker.css">
 *   <script src="week-picker.js"></script>
 *   <script>WeekPicker.attach('#my-week-input');</script>
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) define([], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.WeekPicker = factory();
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // ---------- locales ----------
    var LOCALES = {
        ko: {
            months: ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'],
            weekdays: ['일','월','화','수','목','금','토'],
            weekColumnLabel: '주',
            todayLabel: '이번 주',
            clearLabel: '삭제',
            prevMonthLabel: '이전 달',
            nextMonthLabel: '다음 달',
            monthFormat: function (y, m) { return y + '년 ' + (m + 1) + '월'; },
            placeholder: '----, --번째 주'
        },
        en: {
            months: ['January','February','March','April','May','June','July','August','September','October','November','December'],
            weekdays: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],
            weekColumnLabel: 'Wk',
            todayLabel: 'This week',
            clearLabel: 'Clear',
            prevMonthLabel: 'Previous month',
            nextMonthLabel: 'Next month',
            monthFormat: function (y, m) { return LOCALES.en.months[m] + ' ' + y; },
            placeholder: 'Week ----, --'
        }
    };

    // ---------- date utils (pure) ----------
    function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }

    function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }

    function addMonths(d, n) {
        var y = d.getFullYear(), m = d.getMonth() + n;
        var day = Math.min(d.getDate(), 28);
        return new Date(y, m, day);
    }

    // ISO 8601 week-of-year. Returns { year, week } (year = ISO week-year, may differ from calendar year).
    function isoWeekOfDate(date) {
        var t = startOfDay(date);
        // ISO: week day with Mon=1..Sun=7. Shift to nearest Thursday of this week.
        t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
        var firstThursday = new Date(t.getFullYear(), 0, 4);
        var diffDays = Math.round((t - firstThursday) / 86400000);
        var firstThursdayDOW = (firstThursday.getDay() + 6) % 7; // Mon=0..Sun=6
        var week = 1 + Math.round((diffDays - 3 + firstThursdayDOW) / 7);
        return { year: t.getFullYear(), week: week };
    }

    // Monday of given ISO (year, week)
    function dateOfIsoWeek(year, week) {
        var jan4 = new Date(year, 0, 4);
        var jan4DOW = (jan4.getDay() + 6) % 7; // Mon=0
        var mondayW1 = addDays(jan4, -jan4DOW);
        return addDays(mondayW1, (week - 1) * 7);
    }

    function formatWeekValue(year, week) {
        return String(year) + '-W' + (week < 10 ? '0' + week : String(week));
    }

    function parseWeekValue(s) {
        if (typeof s !== 'string') return null;
        var m = /^(\d{4})-W(\d{2})$/.exec(s);
        if (!m) return null;
        var y = parseInt(m[1], 10), w = parseInt(m[2], 10);
        if (w < 1 || w > 53) return null;
        return { year: y, week: w };
    }

    // 6 rows x 7 columns of Date objects for a month view. firstDayOfWeek: 0=Sun, 1=Mon.
    function monthMatrix(year, month, firstDayOfWeek) {
        var first = new Date(year, month, 1);
        var firstDOW = first.getDay(); // 0=Sun
        var offset = (firstDOW - firstDayOfWeek + 7) % 7;
        var start = addDays(first, -offset);
        var rows = [];
        for (var r = 0; r < 6; r++) {
            var row = [];
            for (var c = 0; c < 7; c++) row.push(addDays(start, r * 7 + c));
            rows.push(row);
        }
        return rows;
    }

    function sameDate(a, b) {
        return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    }

    function resolveLocale(input) {
        if (!input) return LOCALES.ko;
        if (typeof input === 'string') return LOCALES[input] || LOCALES.ko;
        return Object.assign({}, LOCALES.ko, input);
    }

    // ---------- class ----------
    var NS = 'wp-';
    var registry = new WeakMap(); // input -> instance

    function WeekPicker(input, options) {
        this.anchor = input;
        this.options = Object.assign({
            firstDayOfWeek: 1,
            locale: 'ko',
            minDate: null,
            maxDate: null,
            onChange: null,
            zIndex: 1000,
            closeOnSelect: false
        }, options || {});
        this.locale = resolveLocale(this.options.locale);
        this.popup = null;
        this.isOpen = false;
        this.selectedWeek = null; // {year, week}
        var today = new Date();
        this.viewYear = today.getFullYear();
        this.viewMonth = today.getMonth();
        this.focusDate = startOfDay(today);

        this._originalType = input.getAttribute('type') || 'text';
        this._originalReadonly = input.readOnly;
        this._originalRole = input.getAttribute('role');
        this._originalAutocomplete = input.getAttribute('autocomplete');
        this._originalPlaceholder = input.getAttribute('placeholder');

        input.setAttribute('type', 'text');
        input.setAttribute('readonly', 'readonly');
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-haspopup', 'dialog');
        input.setAttribute('aria-expanded', 'false');
        input.setAttribute('autocomplete', 'off');
        if (!input.getAttribute('placeholder')) input.setAttribute('placeholder', this.locale.placeholder);
        input.classList.add(NS + 'anchor');

        // bind handlers once
        this._onInputClick = this._onInputClick.bind(this);
        this._onInputKeydown = this._onInputKeydown.bind(this);
        this._onDocClick = this._onDocClick.bind(this);
        this._onDocKeydown = this._onDocKeydown.bind(this);
        this._onReposition = this._onReposition.bind(this);

        input.addEventListener('click', this._onInputClick);
        input.addEventListener('focus', this._onInputClick);
        input.addEventListener('keydown', this._onInputKeydown);

        // hydrate from input's existing value
        var initial = parseWeekValue(input.value);
        if (initial) {
            this.selectedWeek = initial;
            var mon = dateOfIsoWeek(initial.year, initial.week);
            this.viewYear = mon.getFullYear();
            this.viewMonth = mon.getMonth();
            this.focusDate = mon;
        }
    }

    // --- public API ---
    WeekPicker.attach = function (target, options) {
        var el = typeof target === 'string' ? document.querySelector(target) : target;
        if (!el || el.tagName !== 'INPUT') {
            throw new TypeError('WeekPicker.attach: element not found or not an <input>');
        }
        if (registry.has(el)) registry.get(el).destroy();
        var inst = new WeekPicker(el, options);
        registry.set(el, inst);
        return inst;
    };

    WeekPicker.prototype.open = function () {
        if (this.isOpen) return;
        this.isOpen = true;
        this._buildPopup();
        document.body.appendChild(this.popup);
        this._position();
        document.addEventListener('mousedown', this._onDocClick, true);
        document.addEventListener('keydown', this._onDocKeydown, true);
        window.addEventListener('resize', this._onReposition);
        window.addEventListener('scroll', this._onReposition, true);
        this.anchor.setAttribute('aria-expanded', 'true');
        this.anchor.dispatchEvent(new CustomEvent('week-picker:open', { bubbles: true, detail: { picker: this } }));
    };

    WeekPicker.prototype.close = function () {
        if (!this.isOpen) return;
        this.isOpen = false;
        if (this.popup && this.popup.parentNode) this.popup.parentNode.removeChild(this.popup);
        this.popup = null;
        document.removeEventListener('mousedown', this._onDocClick, true);
        document.removeEventListener('keydown', this._onDocKeydown, true);
        window.removeEventListener('resize', this._onReposition);
        window.removeEventListener('scroll', this._onReposition, true);
        this.anchor.setAttribute('aria-expanded', 'false');
        this.anchor.dispatchEvent(new CustomEvent('week-picker:close', { bubbles: true, detail: { picker: this } }));
    };

    WeekPicker.prototype.getValue = function () {
        return this.anchor.value || null;
    };

    WeekPicker.prototype.setValue = function (value) {
        if (value === null || value === '') {
            this.selectedWeek = null;
            this._writeInput('');
            if (this.isOpen) this._render();
            return;
        }
        var p = parseWeekValue(value);
        if (!p) {
            if (typeof console !== 'undefined' && console.warn) console.warn('[WeekPicker] invalid value "' + value + '"');
            return;
        }
        this.selectedWeek = p;
        var mon = dateOfIsoWeek(p.year, p.week);
        this.viewYear = mon.getFullYear();
        this.viewMonth = mon.getMonth();
        this.focusDate = mon;
        this._writeInput(formatWeekValue(p.year, p.week));
        if (this.isOpen) this._render();
    };

    WeekPicker.prototype.destroy = function () {
        this.close();
        var input = this.anchor;
        input.removeEventListener('click', this._onInputClick);
        input.removeEventListener('focus', this._onInputClick);
        input.removeEventListener('keydown', this._onInputKeydown);
        input.setAttribute('type', this._originalType);
        if (this._originalReadonly) input.setAttribute('readonly', 'readonly'); else input.removeAttribute('readonly');
        if (this._originalRole !== null) input.setAttribute('role', this._originalRole); else input.removeAttribute('role');
        input.removeAttribute('aria-haspopup');
        input.removeAttribute('aria-expanded');
        if (this._originalAutocomplete !== null) input.setAttribute('autocomplete', this._originalAutocomplete); else input.removeAttribute('autocomplete');
        if (this._originalPlaceholder !== null) input.setAttribute('placeholder', this._originalPlaceholder); else input.removeAttribute('placeholder');
        input.classList.remove(NS + 'anchor');
        registry.delete(input);
    };

    // --- private ---
    WeekPicker.prototype._writeInput = function (value) {
        this.anchor.value = value;
        var detail;
        if (this.selectedWeek) {
            var mon = dateOfIsoWeek(this.selectedWeek.year, this.selectedWeek.week);
            detail = {
                value: value,
                year: this.selectedWeek.year,
                week: this.selectedWeek.week,
                monday: mon,
                sunday: addDays(mon, 6)
            };
        } else {
            detail = { value: null, year: null, week: null, monday: null, sunday: null };
        }
        this.anchor.dispatchEvent(new Event('change', { bubbles: true }));
        this.anchor.dispatchEvent(new CustomEvent('week-change', { bubbles: true, detail: detail }));
        if (typeof this.options.onChange === 'function') {
            this.options.onChange(value || null, this.selectedWeek);
        }
    };

    WeekPicker.prototype._onInputClick = function (e) {
        if (!this.isOpen) this.open();
    };

    WeekPicker.prototype._onInputKeydown = function (e) {
        if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.open();
        }
    };

    WeekPicker.prototype._onDocClick = function (e) {
        if (!this.popup) return;
        if (this.popup.contains(e.target) || e.target === this.anchor) return;
        this.close();
    };

    WeekPicker.prototype._onDocKeydown = function (e) {
        if (!this.isOpen) return;
        if (e.key === 'Escape') { e.preventDefault(); this.close(); this.anchor.focus(); return; }
        if (e.key === 'Enter') {
            if (this.popup && this.popup.contains(document.activeElement)) {
                // let button handle via click
            }
            return;
        }
        var key = e.key;
        if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].indexOf(key) === -1) return;
        e.preventDefault();
        var next = new Date(this.focusDate);
        if (key === 'ArrowLeft')  next = addDays(next, -1);
        if (key === 'ArrowRight') next = addDays(next,  1);
        if (key === 'ArrowUp')    next = addDays(next, -7);
        if (key === 'ArrowDown')  next = addDays(next,  7);
        if (key === 'PageUp')     next = addMonths(next, -1);
        if (key === 'PageDown')   next = addMonths(next,  1);
        if (key === 'Home')       next = addDays(next, -((next.getDay() - this.options.firstDayOfWeek + 7) % 7));
        if (key === 'End')        next = addDays(next,  6 - ((next.getDay() - this.options.firstDayOfWeek + 7) % 7));
        this.focusDate = next;
        if (next.getFullYear() !== this.viewYear || next.getMonth() !== this.viewMonth) {
            this.viewYear = next.getFullYear();
            this.viewMonth = next.getMonth();
        }
        this._render();
        var focusedCell = this.popup.querySelector('.' + NS + 'day.is-focused');
        if (focusedCell) focusedCell.focus();
    };

    WeekPicker.prototype._onReposition = function () {
        if (this._rafId) return;
        var self = this;
        this._rafId = requestAnimationFrame(function () {
            self._rafId = null;
            if (self.isOpen) self._position();
        });
    };

    WeekPicker.prototype._buildPopup = function () {
        var popup = document.createElement('div');
        popup.className = NS + 'popup';
        popup.setAttribute('role', 'dialog');
        popup.setAttribute('aria-label', this.locale.todayLabel);
        popup.style.zIndex = String(this.options.zIndex);
        this.popup = popup;
        this._render();
        var self = this;
        popup.addEventListener('click', function (e) { self._onPopupClick(e); });
        popup.addEventListener('mouseover', function (e) { self._onPopupHover(e, true); });
        popup.addEventListener('mouseout',  function (e) { self._onPopupHover(e, false); });
    };

    WeekPicker.prototype._render = function () {
        if (!this.popup) return;
        var L = this.locale;
        var fdow = this.options.firstDayOfWeek;
        var matrix = monthMatrix(this.viewYear, this.viewMonth, fdow);
        var today = startOfDay(new Date());
        var parts = [];

        // header
        parts.push('<div class="' + NS + 'header">');
        parts.push(  '<button class="' + NS + 'month-label" type="button" disabled>');
        parts.push(    '<span class="' + NS + 'month-text">' + esc(L.monthFormat(this.viewYear, this.viewMonth)) + '</span>');
        parts.push(    '<span class="' + NS + 'caret" aria-hidden="true">▾</span>');
        parts.push(  '</button>');
        parts.push(  '<div class="' + NS + 'nav">');
        parts.push(    '<button class="' + NS + 'nav-btn ' + NS + 'prev" type="button" aria-label="' + esc(L.prevMonthLabel) + '">↑</button>');
        parts.push(    '<button class="' + NS + 'nav-btn ' + NS + 'next" type="button" aria-label="' + esc(L.nextMonthLabel) + '">↓</button>');
        parts.push(  '</div>');
        parts.push('</div>');

        // grid
        parts.push('<div class="' + NS + 'grid" role="grid">');
        parts.push(  '<div class="' + NS + 'row ' + NS + 'row-header" role="row">');
        parts.push(    '<div class="' + NS + 'th ' + NS + 'th-wk" role="columnheader">' + esc(L.weekColumnLabel) + '</div>');
        for (var c = 0; c < 7; c++) {
            var dayIdx = (c + fdow) % 7;
            parts.push('<div class="' + NS + 'th" role="columnheader">' + esc(L.weekdays[dayIdx]) + '</div>');
        }
        parts.push(  '</div>');

        // ISO week: label by the Thursday of the visual row (matches Chrome native)
        var thursdayIdx = (4 - fdow + 7) % 7;
        for (var r = 0; r < 6; r++) {
            var row = matrix[r];
            var iso = isoWeekOfDate(row[thursdayIdx]);
            var rowSelected = this.selectedWeek && this.selectedWeek.year === iso.year && this.selectedWeek.week === iso.week;
            parts.push('<div class="' + NS + 'row ' + NS + 'row-week' + (rowSelected ? ' is-selected-row' : '') + '" role="row" data-year="' + iso.year + '" data-week="' + iso.week + '">');
            parts.push(  '<div class="' + NS + 'wknum" role="rowheader">' + iso.week + '</div>');
            for (var cc = 0; cc < 7; cc++) {
                var d = row[cc];
                var outside = d.getMonth() !== this.viewMonth;
                var isToday = sameDate(d, today);
                var isFocused = sameDate(d, this.focusDate);
                var dayCol = (d.getDay() + 7) % 7;
                var cls = NS + 'day';
                if (outside) cls += ' is-outside';
                if (isToday) cls += ' is-today';
                if (rowSelected) cls += ' is-selected';
                if (isFocused) cls += ' is-focused';
                if (dayCol === 0) cls += ' ' + NS + 'day-sun';
                if (dayCol === 6) cls += ' ' + NS + 'day-sat';
                parts.push('<button class="' + cls + '" role="gridcell" type="button" tabindex="' + (isFocused ? '0' : '-1') + '" data-date="' + isoDateStr(d) + '">' + d.getDate() + '</button>');
            }
            parts.push('</div>');
        }
        parts.push('</div>');

        // footer
        parts.push('<div class="' + NS + 'footer">');
        parts.push(  '<button class="' + NS + 'action ' + NS + 'clear" type="button">' + esc(L.clearLabel) + '</button>');
        parts.push(  '<button class="' + NS + 'action ' + NS + 'today" type="button">' + esc(L.todayLabel) + '</button>');
        parts.push('</div>');

        this.popup.innerHTML = parts.join('');
    };

    WeekPicker.prototype._onPopupClick = function (e) {
        var t = e.target;
        if (!(t instanceof Element)) return;
        if (t.closest('.' + NS + 'prev'))  { this._shiftMonth(-1); return; }
        if (t.closest('.' + NS + 'next'))  { this._shiftMonth( 1); return; }
        if (t.closest('.' + NS + 'clear')) { this._clear(); return; }
        if (t.closest('.' + NS + 'today')) { this._selectToday(); return; }
        var row = t.closest('.' + NS + 'row-week');
        if (row) {
            var y = parseInt(row.getAttribute('data-year'), 10);
            var w = parseInt(row.getAttribute('data-week'), 10);
            this._selectWeek(y, w);
        }
    };

    WeekPicker.prototype._onPopupHover = function (e, entering) {
        var t = e.target;
        if (!(t instanceof Element)) return;
        var row = t.closest('.' + NS + 'row-week');
        if (!row) return;
        if (entering) row.classList.add('is-hovered');
        else row.classList.remove('is-hovered');
    };

    WeekPicker.prototype._shiftMonth = function (n) {
        var base = new Date(this.viewYear, this.viewMonth, 1);
        var next = addMonths(base, n);
        this.viewYear = next.getFullYear();
        this.viewMonth = next.getMonth();
        this.focusDate = next;
        this._render();
    };

    WeekPicker.prototype._selectWeek = function (year, week) {
        this.selectedWeek = { year: year, week: week };
        this.focusDate = dateOfIsoWeek(year, week);
        this._writeInput(formatWeekValue(year, week));
        this._render();
        if (this.options.closeOnSelect) this.close();
    };

    WeekPicker.prototype._selectToday = function () {
        var iso = isoWeekOfDate(new Date());
        this.viewYear = new Date().getFullYear();
        this.viewMonth = new Date().getMonth();
        this._selectWeek(iso.year, iso.week);
    };

    WeekPicker.prototype._clear = function () {
        this.selectedWeek = null;
        this._writeInput('');
        this._render();
    };

    WeekPicker.prototype._position = function () {
        if (!this.popup) return;
        var rect = this.anchor.getBoundingClientRect();
        var scrollX = window.pageXOffset || document.documentElement.scrollLeft;
        var scrollY = window.pageYOffset || document.documentElement.scrollTop;
        var vw = window.innerWidth;
        var vh = window.innerHeight;

        // reset to measure
        this.popup.style.position = 'absolute';
        this.popup.style.top = '0px';
        this.popup.style.left = '0px';
        this.popup.style.visibility = 'hidden';
        var pw = this.popup.offsetWidth;
        var ph = this.popup.offsetHeight;
        this.popup.style.visibility = '';

        var top = rect.bottom + scrollY + 4;
        var left = rect.left + scrollX;

        // flip vertical
        if (rect.bottom + ph + 8 > vh && rect.top - ph - 4 > 0) {
            top = rect.top + scrollY - ph - 4;
        }
        // clamp horizontal
        if (left + pw > scrollX + vw - 8) left = scrollX + vw - pw - 8;
        if (left < scrollX + 8) left = scrollX + 8;

        this.popup.style.top = top + 'px';
        this.popup.style.left = left + 'px';
    };

    // --- helpers ---
    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
    }

    function isoDateStr(d) {
        var y = d.getFullYear();
        var m = d.getMonth() + 1;
        var dd = d.getDate();
        return y + '-' + (m < 10 ? '0' + m : m) + '-' + (dd < 10 ? '0' + dd : dd);
    }

    // expose utils for testing
    WeekPicker._utils = {
        isoWeekOfDate: isoWeekOfDate,
        dateOfIsoWeek: dateOfIsoWeek,
        parseWeekValue: parseWeekValue,
        formatWeekValue: formatWeekValue,
        monthMatrix: monthMatrix
    };

    return WeekPicker;
}));
