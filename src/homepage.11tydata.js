// homepage.11tydata.js
// Settings for the homepage (/), which shows the project gallery on a computer.
// On a phone it sends you to the Explore page (/explore/) instead.
// "Header turns white when scrolling" is the same checkbox as the Work page's
// (/admin -> Pages -> Work page).
module.exports = {
  mobileHome: true,
  eleventyComputed: {
    headerLight: (data) => !(data.home && data.home.header_light === false),
  },
};
