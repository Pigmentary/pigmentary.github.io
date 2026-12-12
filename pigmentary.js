
/*!
 * Pigmentary.js v1.0.0
 * Browser library for the Pigmentary palette collection.
 *
 * Usage:
 *   await Pigmentary.fetch();
 *   const id = Pigmentary.random();
 *   const palette = Pigmentary.get(id);
 *   const svg = await Pigmentary.display(id, "svg");
 *   const png = await Pigmentary.display(id, "png", {
 *     width: 1200,
 *     height: "auto"
 *   });
 */
(function (root, factory) {
  const library = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = library;
  }

  if (root) {
    root.Pigmentary = library;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SOURCE_URL =
    "https://raw.githubusercontent.com/Pigmentary/pigmentary.github.io/refs/heads/main/palettes.json";

  let palettes = null;
  let paletteMap = new Map();
  let pendingFetch = null;

  function ensureLoaded() {
    if (!palettes) {
      throw new Error(
        "Pigmentary data is not loaded. Call and await Pigmentary.fetch() first."
      );
    }
  }

  function parseSvgColors(svgText) {
    if (typeof DOMParser === "undefined") {
      throw new Error("Pigmentary.get() requires DOMParser.");
    }

    const doc = new DOMParser().parseFromString(
      svgText,
      "image/svg+xml"
    );

    if (doc.querySelector("parsererror")) {
      throw new Error("Invalid SVG markup.");
    }

    const groups = Array.from(
      doc.querySelectorAll(".palette-swatch-group")
    );

    return groups.map((group) => {
      const hexNode =
        group.querySelector(".palette-swatch-hex") ||
        group.querySelector("[data-hex]");

      const nameNode = group.querySelector(".palette-swatch-name");

      const hex =
        (hexNode &&
          (hexNode.textContent ||
            hexNode.getAttribute("data-hex"))) ||
        group.getAttribute("data-hex") ||
        "";

      return {
        name: nameNode ? nameNode.textContent.trim() : "",
        hex: hex.trim().toUpperCase()
      };
    }).filter(color => color.hex);
  }

  function getViewBox(svgText) {
    const doc = new DOMParser().parseFromString(
      svgText,
      "image/svg+xml"
    );

    const svg = doc.documentElement;
    const viewBox = (svg.getAttribute("viewBox") || "").trim();

    if (viewBox) {
      const values = viewBox.split(/[\s,]+/).map(Number);

      if (
        values.length === 4 &&
        values.every(Number.isFinite) &&
        values[2] > 0 &&
        values[3] > 0
      ) {
        return {
          width: values[2],
          height: values[3]
        };
      }
    }

    const width = parseFloat(svg.getAttribute("width"));
    const height = parseFloat(svg.getAttribute("height"));

    if (width > 0 && height > 0) {
      return { width, height };
    }

    throw new Error(
      "SVG does not contain usable dimensions or viewBox."
    );
  }

  function resolveDimensions(svgText, size) {
    const original = getViewBox(svgText);
    const requested = size || {};

    let width = requested.width == null
      ? "auto"
      : requested.width;

    let height = requested.height == null
      ? "auto"
      : requested.height;

    if (
      width !== "auto" &&
      (!Number.isFinite(Number(width)) || Number(width) <= 0)
    ) {
      throw new TypeError(
        'width must be a positive number or "auto".'
      );
    }

    if (
      height !== "auto" &&
      (!Number.isFinite(Number(height)) || Number(height) <= 0)
    ) {
      throw new TypeError(
        'height must be a positive number or "auto".'
      );
    }

    if (width === "auto" && height === "auto") {
      width = original.width;
      height = original.height;
    } else if (width === "auto") {
      height = Number(height);
      width = height * original.width / original.height;
    } else if (height === "auto") {
      width = Number(width);
      height = width * original.height / original.width;
    } else {
      width = Number(width);
      height = Number(height);
    }

    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height))
    };
  }

  function resizedSvg(svgText, dimensions) {
    const doc = new DOMParser().parseFromString(
      svgText,
      "image/svg+xml"
    );

    const svg = doc.documentElement;

    svg.setAttribute("width", String(dimensions.width));
    svg.setAttribute("height", String(dimensions.height));

    return new XMLSerializer().serializeToString(svg);
  }

  async function svgToPng(svgText, dimensions) {
    if (
      typeof document === "undefined" ||
      typeof Image === "undefined"
    ) {
      throw new Error(
        "PNG output requires browser Canvas and Image support."
      );
    }

    const finalSvg = resizedSvg(svgText, dimensions);

    const blob = new Blob(
      [finalSvg],
      { type: "image/svg+xml;charset=utf-8" }
    );

    const objectUrl = URL.createObjectURL(blob);

    try {
      const image = new Image();
      image.decoding = "async";

      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(
          new Error("Could not render SVG as an image.")
        );

        image.src = objectUrl;
      });

      const canvas = document.createElement("canvas");

      canvas.width = dimensions.width;
      canvas.height = dimensions.height;

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Could not create Canvas context.");
      }

      context.drawImage(
        image,
        0,
        0,
        dimensions.width,
        dimensions.height
      );

      return await new Promise((resolve, reject) => {
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            resolve(pngBlob);
          } else {
            reject(new Error("PNG encoding failed."));
          }
        }, "image/png");
      });

    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const Pigmentary = {

    version: "1.0.0",
    source: SOURCE_URL,

    /**
     * Fetch the complete palette collection.
     * Use { refresh: true } to fetch the latest version again.
     */
    async fetch(options) {
      const refresh = Boolean(
        options && options.refresh
      );

      if (palettes && !refresh) {
        return palettes;
      }

      if (pendingFetch && !refresh) {
        return pendingFetch;
      }

      pendingFetch = (async () => {
        const response = await globalThis.fetch(
          SOURCE_URL,
          {
            cache: refresh ? "no-cache" : "default"
          }
        );

        if (!response.ok) {
          throw new Error(
            `Pigmentary fetch failed: HTTP ${response.status}`
          );
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          throw new Error(
            "Expected a JSON array of palettes."
          );
        }

        const valid = data.filter(
          item =>
            item &&
            typeof item.id === "string" &&
            typeof item.svg === "string"
        );

        if (valid.length === 0) {
          throw new Error(
            "No valid palettes found."
          );
        }

        palettes = valid;

        paletteMap = new Map(
          valid.map(item => [item.id, item])
        );

        return palettes;
      })();

      try {
        return await pendingFetch;
      } finally {
        pendingFetch = null;
      }
    },

    /**
     * Return a random palette ID.
     */
    random() {
      ensureLoaded();

      const index = Math.floor(
        Math.random() * palettes.length
      );

      return palettes[index].id;
    },

    /**
     * Return palette metadata and colour information.
     */
    get(id) {
      ensureLoaded();

      const item = paletteMap.get(String(id));

      if (!item) {
        throw new Error(
          `Palette not found: ${id}`
        );
      }

      return {
        id: item.id,
        name: item.name || item.filename || item.id,
        filename: item.filename || null,
        colors: parseSvgColors(item.svg)
      };
    },

    /**
     * Return SVG string or PNG Blob.
     *
     * @param {string} id Palette ID.
     * @param {"svg"|"png"} format Output format.
     * @param {object} size Dimensions.
     *
     * Set either width or height to "auto".
     * The other dimension is calculated proportionally.
     */
    async display(id, format, size) {
      ensureLoaded();

      const item = paletteMap.get(String(id));

      if (!item) {
        throw new Error(
          `Palette not found: ${id}`
        );
      }

      const outputFormat = String(
        format || "svg"
      ).toLowerCase();

      if (
        outputFormat !== "svg" &&
        outputFormat !== "png"
      ) {
        throw new TypeError(
          'format must be either "svg" or "png".'
        );
      }

      const dimensions = resolveDimensions(
        item.svg,
        size
      );

      if (outputFormat === "svg") {
        return resizedSvg(item.svg, dimensions);
      }

      return svgToPng(item.svg, dimensions);
    }

  };

  return Object.freeze(Pigmentary);
});
