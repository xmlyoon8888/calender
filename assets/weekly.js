function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
}

ready(function () {
    var logEl = document.getElementById("event-log");
    logEl.textContent = "";

    function pad2(n) {
        return (n < 10 ? "0" : "") + n;
    }
    function now() {
        var d = new Date();
        return (
            pad2(d.getHours()) +
            ":" +
            pad2(d.getMinutes()) +
            ":" +
            pad2(d.getSeconds()) +
            "." +
            String(d.getMilliseconds()).padStart(3, "0")
        );
    }
    function log(id, type, info) {
        var cls =
            "ev-" +
            (type === "week-change"
                ? "change"
                : type === "week-picker:open"
                  ? "open"
                  : type === "week-picker:close"
                    ? "close"
                    : "change");
        var line =
            '<span class="ts">[' +
            now() +
            "]</span> " +
            '<span class="' +
            cls +
            '">' +
            type.padEnd(18) +
            "</span> " +
            "#" +
            id +
            "  " +
            info;
        logEl.insertAdjacentHTML("afterbegin", line + "\n");
    }
    window.clearLog = function () {
        logEl.textContent = "";
    };

    function bind(id, outId, options) {
        var el = document.getElementById(id);
        var out = document.getElementById(outId);
        var inst = WeekPicker.attach(el, options);
        el.addEventListener("week-change", function (e) {
            var d = e.detail;
            out.textContent = d.value || "—";
            log(
                id,
                "week-change",
                d.value
                    ? d.value +
                          "  Mon=" +
                          d.monday.toISOString().slice(0, 10) +
                          "  Sun=" +
                          d.sunday.toISOString().slice(0, 10)
                    : "(cleared)",
            );
        });
        el.addEventListener("week-picker:open", function () {
            log(id, "week-picker:open", "");
        });
        el.addEventListener("week-picker:close", function () {
            log(id, "week-picker:close", "");
        });
        return inst;
    }

    window.wp1 = bind("wp1", "wp1-out", { locale: "ko" });
    window.wp2 = bind("wp2", "wp2-out", {
        locale: "en",
        firstDayOfWeek: 0,
    });
    window.wp3 = bind("wp3", "wp3-out", { locale: "ko" });
    window.wp4 = bind("wp4", "wp4-out", { locale: "ko" });

    // API helpers
    window.alertValue = function () {
        alert("wp4.getValue() = " + JSON.stringify(wp4.getValue()));
    };
    window.destroyWp4 = function () {
        if (!window.wp4) {
            alert("이미 destroy됨");
            return;
        }
        window.wp4.destroy();
        window.wp4 = null;
        log("wp4", "destroyed", "instance removed, type reverted");
    };
    window.reattachWp4 = function () {
        if (window.wp4) {
            alert("이미 attach됨");
            return;
        }
        window.wp4 = bind("wp4", "wp4-out", { locale: "ko" });
        log("wp4", "re-attached", "");
    };

    // Live algorithm verification
    var algoLog = document.getElementById("algo-log");
    var U = WeekPicker._utils;
    var cases = [
        { d: new Date(2026, 3, 20), exp: "2026-W17" },
        { d: new Date(2021, 0, 1), exp: "2020-W53" },
        { d: new Date(2020, 11, 31), exp: "2020-W53" },
        { d: new Date(2026, 0, 1), exp: "2026-W01" },
        { d: new Date(2024, 11, 30), exp: "2025-W01" },
        { d: new Date(2019, 11, 30), exp: "2020-W01" },
    ];
    var out = [];
    var ok = 0;
    cases.forEach(function (c) {
        var r = U.isoWeekOfDate(c.d);
        var got = U.formatWeekValue(r.year, r.week);
        var pass = got === c.exp;
        if (pass) ok++;
        out.push(
            (pass ? "PASS " : "FAIL ") +
                c.d.toDateString().padEnd(18) +
                " → " +
                got +
                "  (expected " +
                c.exp +
                ")",
        );
    });
    var mon = U.dateOfIsoWeek(2026, 17);
    out.push("");
    out.push(
        "dateOfIsoWeek(2026, 17) = " +
            mon.toDateString() +
            "  (expected Mon Apr 20 2026)",
    );
    out.push(
        'parseWeekValue("2026-W17") = ' +
            JSON.stringify(U.parseWeekValue("2026-W17")),
    );
    out.push(
        'parseWeekValue("garbage")  = ' +
            JSON.stringify(U.parseWeekValue("garbage")),
    );
    out.push("");
    out.push("Summary: " + ok + " / " + cases.length + " pass");
    algoLog.textContent = out.join("\n");
});