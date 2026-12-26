(function () {
  "use strict";

  var signedInUser = null;
  try {
    signedInUser = sessionStorage.getItem("signedInUser");
  } catch (e) {
    signedInUser = null;
  }

  function applyAuthUI() {
    var signedIn = !!signedInUser;
    var inNodes = document.querySelectorAll('[data-auth="in"]');
    var outNodes = document.querySelectorAll('[data-auth="out"]');
    var i;

    for (i = 0; i < inNodes.length; i++) inNodes[i].hidden = !signedIn;
    for (i = 0; i < outNodes.length; i++) outNodes[i].hidden = signedIn;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyAuthUI);
  } else {
    applyAuthUI();
  }

  window.SiteAuth = {
    getUser: function () {
      return signedInUser;
    },
    signOut: function () {
      try {
        sessionStorage.removeItem("signedInUser");
      } catch (e) {}
      window.location.href = "index.html";
    },
    requireSignIn: function () {
      if (!signedInUser) {
        window.location.replace("signin.html");
        return false;
      }
      return true;
    }
  };
})();
