// personal-projects.11tydata.js
// Settings shared by every file in src/personal-projects/ (the "Personal
// Projects" collection in /admin). They work exactly like the ones in
// src/projects/ — same page template, same gallery — except that they are
// shown on the About page and in Explore, not on the Work page.
module.exports = {
  layout: "layouts/project.njk",
  // The page's "← Back" link goes to About, not Work.
  backUrl: "/about/",
  backLabel: "← Back to about",
  eleventyComputed: {
    permalink: (data) => (data.draft ? false : data.permalink),
  },
};
