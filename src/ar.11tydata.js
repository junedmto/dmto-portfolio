// ar.11tydata.js
// The AR gallery at /ar/ (phones only, not linked from anywhere yet).
// It uses the same list of pictures as the Explore page, so anything you add
// in /admin shows up here too. The scene itself: assets/js/ar.bundle.js
// (source in tools/ar/entry.js, rebuilt with "npm run build:ar").
const explore = require("./explore.11tydata.js");

module.exports = {
  layout: "layouts/base.njk",
  permalink: "/ar/",
  eleventyExcludeFromCollections: true,
  noindex: true,
  hideFooter: true,
  noReveal: true,
  bodyClass: "page-ar",
  extraCss: ["/assets/css/ar.css"],
  extraJs: ["/assets/js/ar.bundle.js"],
  eleventyComputed: {
    arItems: explore.eleventyComputed.exploreItems,
  },
};
