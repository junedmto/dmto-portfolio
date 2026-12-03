// .eleventy.js
// This file configures Eleventy (the static site generator that turns the
// Markdown files you (or the /admin CMS) write into the actual HTML pages
// that get published. You shouldn't need to touch this file day-to-day —
// it only needs changes if you want to change the site's folder structure
// or add new build behaviour.

const fs = require("fs");
const path = require("path");
const { imageSize } = require("image-size");
const { execFileSync } = require("child_process");

// ffprobe (bundled via the "ffprobe-static" package) reads a video's
// dimensions at build time, the same way image-size does for photos.
let ffprobePath = null;
try {
  ffprobePath = require("ffprobe-static").path;
} catch (error) {
  ffprobePath = "ffprobe"; // fall back to one installed on the machine
}

// File types treated as video in a gallery; everything else is an image.
const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov", ".m4v"];
const isVideoPath = (p) =>
  typeof p === "string" && VIDEO_EXTENSIONS.includes(path.extname(p).toLowerCase());

// A gallery entry can be a plain path string (what the CMS writes) or an
// {image: path} object (older hand-written files). This returns the path.
const entryPath = (entry) => (entry && entry.image ? entry.image : entry);

module.exports = function (eleventyConfig) {
  // Copy these folders/files straight into the output as-is (no processing).
  // This is how CSS, JS, and any images you upload through the CMS end up
  // on the live site.
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("admin");
  eleventyConfig.addPassthroughCopy({ "src/favicon.svg": "favicon.svg" });

  // Makes {{ currentYear }} available in any template — used in the footer.
  eleventyConfig.addGlobalData("currentYear", () => new Date().getFullYear());

  // Makes {{ hasLogo }} available in any template. True only if a real
  // file exists at the path set in src/_data/site.json's "logo" value —
  // so the nav shows your logo automatically once you add that file,
  // and safely falls back to the text wordmark until then (rather than
  // a broken image icon).
  eleventyConfig.addGlobalData("hasLogo", () => {
    const site = require("./src/_data/site.json");
    if (!site.logo) return false;
    const diskPath = path.join(__dirname, "src", site.logo.replace(/^\//, ""));
    return fs.existsSync(diskPath);
  });

  // Makes {{ navImages.about }} and {{ navImages.contact }} available in any
  // template. Each is true only if a real file exists at the path set in
  // src/_data/site.json ("nav_about" / "nav_contact"). The header then shows
  // your drawn "About" / "Contact" images, and falls back to plain text for
  // any that haven't been added yet.
  eleventyConfig.addGlobalData("navImages", () => {
    const site = require("./src/_data/site.json");
    const exists = (file) =>
      Boolean(file) && fs.existsSync(path.join(__dirname, "src", file.replace(/^\//, "")));
    return { about: exists(site.nav_about), contact: exists(site.nav_contact) };
  });

  // aspectRatio: given an image path as stored by the CMS (e.g.
  // "/assets/img/uploads/photo.jpg"), reads the actual file on disk and
  // returns its width divided by its height.
  //
  // This is what makes the justified gallery layout work: knowing each
  // image's true shape at build time lets the CSS size every row so the
  // images in it share one height and fill the full width — without ever
  // cropping or distorting them. Results are cached so an image used
  // several times is only measured once.
  const imageRatioCache = new Map();
  eleventyConfig.addFilter("aspectRatio", (imagePath) => {
    const FALLBACK = 1.5; // used if the file can't be read
    if (!imagePath || typeof imagePath !== "string") return FALLBACK;
    if (imageRatioCache.has(imagePath)) return imageRatioCache.get(imagePath);

    // The CMS stores paths as site URLs ("/assets/..."), but on disk
    // they live under "src/assets/...".
    const diskPath = path.join(__dirname, "src", imagePath.replace(/^\//, ""));

    let ratio = FALLBACK;
    try {
      if (isVideoPath(imagePath)) {
        // Video: ask ffprobe for the size, and swap width/height if the
        // clip is stored rotated (typical of phone footage).
        const out = execFileSync(
          ffprobePath,
          ["-v", "error", "-select_streams", "v:0", "-print_format", "json",
           "-show_streams",
           diskPath],
          { encoding: "utf8" }
        );
        const stream = JSON.parse(out).streams[0];
        let { width, height } = stream;
        const rotation = Math.abs(
          Number((stream.side_data_list && stream.side_data_list[0] && stream.side_data_list[0].rotation) ||
                 (stream.tags && stream.tags.rotate) || 0)
        );
        if (rotation === 90 || rotation === 270) [width, height] = [height, width];
        if (width && height) ratio = width / height;
      } else {
        const { width, height } = imageSize(fs.readFileSync(diskPath));
        if (width && height) ratio = width / height;
      }
    } catch (error) {
      // File missing or unreadable (e.g. a broken path in a project
      // file) — fall back rather than failing the whole build. For
      // videos, the page also corrects itself in the browser (main.js).
      console.warn(`[aspectRatio] could not measure ${imagePath}`);
    }

    imageRatioCache.set(imagePath, ratio);
    return ratio;
  });

  // hasAudio: true if a video file contains an audio track. Used to show
  // the sound button only on videos that actually have sound.
  const audioCache = new Map();
  const videoHasAudio = (src) => {
    if (!isVideoPath(src)) return false;
    if (audioCache.has(src)) return audioCache.get(src);
    let result = false;
    try {
      const out = execFileSync(
        ffprobePath,
        ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type",
         "-of", "csv=p=0", path.join(__dirname, "src", src.replace(/^\//, ""))],
        { encoding: "utf8" }
      );
      result = out.trim().length > 0;
    } catch (error) {
      result = false;
    }
    audioCache.set(src, result);
    return result;
  };

  // isVideo: true if a gallery entry points at a video file.
  // Pulls the video ID out of a YouTube link (watch, youtu.be, embed, shorts
  // or live links all work), or accepts a bare 11-character ID.
  eleventyConfig.addFilter("youtubeId", (value) => {
    const text = String(value || "").trim();
    if (/^[\w-]{11}$/.test(text)) return text;
    const match = text.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
    return match ? match[1] : "";
  });

  // renderMarkdown: turns a Markdown text from the front matter (such as the
  // "About me" text on the About page) into HTML.
  const mdRender = require("markdown-it")({ html: true, breaks: false });
  eleventyConfig.addFilter("renderMarkdown", (text) => (text ? mdRender.render(String(text)) : ""));

  eleventyConfig.addFilter("isVideo", (entry) => isVideoPath(entryPath(entry)));

  // splitRows: cuts any list into rows using a "Photos per row" style
  // text such as "3, 2, 4" (3 items in the first row, 2 in the second,
  // 4 in the third). Items left over after the layout runs out go into
  // one final automatic row. With no layout, everything is automatic.
  // Each row is { manual: true|false, items: [...] }.
  const splitRows = (items, layout) => {
    if (!items || !items.length) return [];
    const counts = String(layout || "")
      .split(/[^0-9]+/)
      .map(Number)
      .filter((n) => n > 0);

    const rows = [];
    let cursor = 0;
    for (const count of counts) {
      if (cursor >= items.length) break;
      rows.push({ manual: true, items: items.slice(cursor, cursor + count) });
      cursor += count;
    }
    if (cursor < items.length) {
      rows.push({ manual: false, items: items.slice(cursor) });
    }
    return rows;
  };
  eleventyConfig.addFilter("splitRows", splitRows);

  // galleryRows: a project's gallery (photos and videos) as rows, using
  // that project's own "Photos per row" setting.
  // Each item is { src, isVideo, hasAudio }.
  eleventyConfig.addFilter("galleryRows", (gallery, layout) => {
    const items = (gallery || []).map((entry) => {
      const src = entryPath(entry);
      return { src, isVideo: isVideoPath(src), hasAudio: videoHasAudio(src) };
    });
    return splitRows(items, layout);
  });

  // homeTiles: the list of tiles shown on the homepage, one per visible
  // project. A tile's picture is the project's separate "Homepage image"
  // (cover) if one was uploaded, otherwise the first item of its gallery.
  // Projects with neither are left out.
  eleventyConfig.addFilter("homeTiles", (projects) => {
    return (projects || [])
      .map((project) => {
        const data = project.data;
        const first = data.gallery && data.gallery.length ? entryPath(data.gallery[0]) : null;
        const cover = data.cover ? entryPath(data.cover) : first;
        return {
          url: project.url,
          title: data.title,
          category: data.category_other ? data.category_other : data.category,
          cover,
          isVideo: isVideoPath(cover),
        };
      })
      .filter((tile) => tile.cover);
  });

  // "projects" is the collection of every project page. Order comes from
  // dragging entries around in /admin (stored as the "order" field —
  // see admin/config.yml's "reorder" option); any project that hasn't
  // been manually placed yet (no "order" set) falls back to sorting by
  // when its file was last touched (Eleventy's automatic "date", not a
  // field you set yourself), and sorts after every manually-ordered
  // project.
  eleventyConfig.addCollection("projects", (collectionApi) => {
    return collectionApi
      .getFilteredByGlob("src/projects/*.md")
      // Projects marked "Hidden (draft)" in the CMS stay out of the site.
      .filter((item) => !item.data.draft)
      .sort((a, b) => {
      const orderA = a.data.order;
      const orderB = b.data.order;
      if (orderA != null && orderB != null) return orderA - orderB;
      if (orderA != null) return -1;
      if (orderB != null) return 1;
      return b.date - a.date;
    });
  });

  // "personalProjects" works like "projects" above, for the files in
  // src/personal-projects/ (the "Personal Projects" collection in /admin).
  // They appear on the About page and in Explore, but not on the Work page.
  eleventyConfig.addCollection("personalProjects", (collectionApi) => {
    return collectionApi
      .getFilteredByGlob("src/personal-projects/*.md")
      .filter((item) => !item.data.draft)
      .sort((a, b) => {
        const orderA = a.data.order;
        const orderB = b.data.order;
        if (orderA != null && orderB != null) return orderA - orderB;
        if (orderA != null) return -1;
        if (orderB != null) return 1;
        return b.date - a.date;
      });
  });

  return {
    dir: {
      input: "src",
      includes: "_includes",
      output: "_site",
    },
    // Markdown files use Nunjucks for any {{ }} in the front matter/layout,
    // and Nunjucks is also our templating language for .njk files.
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
};
