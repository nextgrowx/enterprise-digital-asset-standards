(function () {
  function resolveUrl(base, path) {
    if (!base || base === ".") return path;
    return base.replace(/\/+$/, "") + "/" + path.replace(/^\/+/, "");
  }

  // Ensure left-sidebar search form preserves Chinese query strings reliably
  function goSearchFromSidebar(input, ev) {
    var term = ((input && input.value) || "").trim();
    if (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    var target = resolveUrl(
      typeof window.base_url === "string" ? window.base_url : ".",
      "search.html"
    );
    window.location.href =
      target + (term ? "?q=" + encodeURIComponent(term) : "");
  }

  window.addEventListener(
    "submit",
    function (ev) {
      var form = ev.target;
      if (form && form.id === "rtd-search-form") {
        var input = form.querySelector('input[name="q"]');
        if (input) goSearchFromSidebar(input, ev);
      }
    },
    true
  );

  var sideInput = document.querySelector('#rtd-search-form input[name="q"]');
  if (sideInput) {
    sideInput.addEventListener(
      "keydown",
      function (ev) {
        if (ev.key === "Enter" && !ev.isComposing) {
          goSearchFromSidebar(sideInput, ev);
        }
      },
      true
    );
  }

  var queryInput = document.getElementById("mkdocs-search-query");
  var resultsBox = document.getElementById("mkdocs-search-results");
  if (!queryInput || !resultsBox) return;

  // Replace default Lunr worker with deterministic CJK + English full-text matcher
  if (window.searchWorker) {
    window.searchWorker.onmessage = null;
    try {
      window.searchWorker.terminate();
    } catch (_) {}
  }

  var indexDocs = null;

  function escapeText(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function buildSnippet(text, firstTerm) {
    var clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    var lower = clean.toLowerCase();
    var pos = firstTerm ? lower.indexOf(firstTerm) : -1;
    var start = pos > 45 ? pos - 45 : 0;
    var slice = clean.slice(start, start + 150);
    return (start > 0 ? "…" : "") + slice + (start + 150 < clean.length ? "…" : "");
  }

  function renderMatches(rawQuery) {
    var q = String(rawQuery || "").trim();
    while (resultsBox.firstChild) {
      resultsBox.removeChild(resultsBox.firstChild);
    }
    if (!q) {
      resultsBox.insertAdjacentHTML(
        "beforeend",
        "<p>请输入中文或英文关键词进行检索（例如：验收、源码、独立站、GEO、报价）。</p>"
      );
      return;
    }
    if (!indexDocs) {
      resultsBox.insertAdjacentHTML("beforeend", "<p>正在加载检索索引…</p>");
      return;
    }

    var terms = q
      .toLowerCase()
      .split(/\s+/)
      .filter(function (t) {
        return t.length > 0;
      });

    var scored = [];
    for (var i = 0; i < indexDocs.length; i++) {
      var d = indexDocs[i];
      var title = String(d.title || "");
      var text = String(d.text || "");
      var hayTitle = title.toLowerCase();
      var hayAll = hayTitle + "\n" + text.toLowerCase();

      var matchedAll = true;
      var score = 0;
      for (var j = 0; j < terms.length; j++) {
        var term = terms[j];
        if (hayAll.indexOf(term) === -1) {
          matchedAll = false;
          break;
        }
        if (hayTitle.indexOf(term) !== -1) score += 10;
        score += 1;
      }
      if (matchedAll) {
        if ((d.location || "").indexOf("#") === -1) score += 3;
        scored.push({
          location: d.location,
          title: title,
          summary: buildSnippet(text, terms[0]),
          score: score
        });
      }
    }

    scored.sort(function (a, b) {
      return b.score - a.score;
    });

    if (scored.length === 0) {
      resultsBox.insertAdjacentHTML(
        "beforeend",
        "<p>未找到与“" + escapeText(q) + "”匹配的条款。</p>"
      );
      return;
    }

    var base = typeof window.base_url === "string" ? window.base_url : ".";
    for (var k = 0; k < scored.length; k++) {
      var item = scored[k];
      var href = resolveUrl(base, item.location);
      var html =
        '<article><h3><a href="' +
        escapeText(href) +
        '">' +
        escapeText(item.title) +
        "</a></h3><p>" +
        escapeText(item.summary) +
        "</p></article>";
      resultsBox.insertAdjacentHTML("beforeend", html);
    }
  }

  window.doSearch = function () {
    renderMatches(queryInput.value);
  };

  var contentForm = document.getElementById("content_search");
  if (contentForm) {
    contentForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      renderMatches(queryInput.value);
    });
  }

  queryInput.addEventListener("input", function () {
    renderMatches(queryInput.value);
  });
  queryInput.addEventListener("keyup", function () {
    renderMatches(queryInput.value);
  });

  var params = new URLSearchParams(window.location.search || "");
  var initialQ = params.get("q") || "";
  if (initialQ) {
    queryInput.value = initialQ;
  }

  var indexUrl = resolveUrl(
    typeof window.base_url === "string" ? window.base_url : ".",
    "search/search_index.json"
  );
  fetch(indexUrl)
    .then(function (r) {
      return r.json();
    })
    .then(function (payload) {
      indexDocs = (payload && payload.docs) || [];
      renderMatches(queryInput.value);
    })
    .catch(function () {
      resultsBox.innerHTML = "<p>检索索引加载失败，请刷新页面重试。</p>";
    });
})();
