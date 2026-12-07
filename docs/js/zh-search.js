(function () {
  function resolveUrl(base, path) {
    if (!base || base === ".") return path;
    return base.replace(/\/+$/, "") + "/" + path.replace(/^\/+/, "");
  }

  // 1. Intercept MkDocs' default English-only search/worker.js BEFORE search/main.js loads
  var NativeWorker = window.Worker;
  if (typeof NativeWorker === "function") {
    window.Worker = function (scriptURL, options) {
      if (String(scriptURL || "").indexOf("search/worker.js") !== -1) {
        return {
          postMessage: function () {},
          terminate: function () {},
          addEventListener: function () {},
          removeEventListener: function () {},
          onmessage: null,
          onerror: null
        };
      }
      return options !== undefined
        ? new NativeWorker(scriptURL, options)
        : new NativeWorker(scriptURL);
    };
    window.Worker.prototype = NativeWorker.prototype;
  }

  function bootZhSearch() {
    // 2. Replace #rtd-search-form with a clean non-form container so neither native <form>
    //    nor external addons can trigger a second empty search.html?q= navigation
    var sideForm = document.getElementById("rtd-search-form");
    if (sideForm && sideForm.parentNode) {
      var wrapper = document.createElement("div");
      wrapper.id = "ngx-doc-search-box";
      wrapper.className = sideForm.className || "wy-form";
      var sideInput = document.createElement("input");
      sideInput.type = "text";
      sideInput.id = "ngx-side-search-input";
      sideInput.placeholder = "检索条款（如：验收、源码）";
      sideInput.setAttribute("aria-label", "Search docs");
      sideInput.setAttribute("autocomplete", "off");
      wrapper.appendChild(sideInput);
      sideForm.parentNode.replaceChild(wrapper, sideForm);

      sideInput.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" && !ev.isComposing) {
          ev.preventDefault();
          ev.stopPropagation();
          var term = (sideInput.value || "").trim();
          var target = resolveUrl(
            typeof window.base_url === "string" ? window.base_url : ".",
            "search.html"
          );
          window.location.href =
            target + (term ? "?q=" + encodeURIComponent(term) : "");
        }
      });
    }

    // 3. On search.html, take sole ownership of #mkdocs-search-query and #mkdocs-search-results
    var origInput = document.getElementById("mkdocs-search-query");
    var resultsBox = document.getElementById("mkdocs-search-results");
    if (!origInput || !resultsBox) return;

    var queryInput = origInput.cloneNode(true);
    queryInput.placeholder = "输入中文或英文关键词检索全文条款…";
    origInput.parentNode.replaceChild(queryInput, origInput);

    var contentForm = document.getElementById("content_search");
    if (contentForm) {
      contentForm.addEventListener("submit", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        renderMatches(queryInput.value);
      });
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
      return (
        (start > 0 ? "…" : "") +
        slice +
        (start + 150 < clean.length ? "…" : "")
      );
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
        resultsBox.insertAdjacentHTML(
          "beforeend",
          "<p>正在加载检索索引…</p>"
        );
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
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootZhSearch);
  } else {
    setTimeout(bootZhSearch, 0);
  }
})();
