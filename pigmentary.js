
/*!
 * Pigmentary
 * Lightweight JavaScript palette library
 * No dependencies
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

    const DEFAULT_DATA_URL =
        "https://raw.githubusercontent.com/Pigmentary/pigmentary.github.io/refs/heads/main/palettes.json";

    let palettes = [];
    let paletteMap = new Map();
    let dataURL = DEFAULT_DATA_URL;
    let loadingPromise = null;

    /*
     * Fetch palette data
     *
     * options:
     * {
     *   url: "custom JSON URL",
     *   refresh: true
     * }
     */

    async function fetchPalettes(options = {}) {

        if (typeof options === "string") {
            options = { url: options };
        }

        const requestedURL = options.url || dataURL;

        if (options.refresh) {
            palettes = [];
            paletteMap.clear();
            loadingPromise = null;
        }

        if (palettes.length && requestedURL === dataURL) {
            return palettes;
        }

        if (loadingPromise && requestedURL === dataURL) {
            return loadingPromise;
        }

        dataURL = requestedURL;

        loadingPromise = (async function () {

            const response = await fetch(dataURL, {
                cache: options.refresh ? "reload" : "default"
            });

            if (!response.ok) {
                throw new Error(
                    "Pigmentary: Unable to fetch palette data. HTTP " +
                    response.status
                );
            }

            const data = await response.json();

            if (!Array.isArray(data)) {
                throw new Error(
                    "Pigmentary: palettes.json must contain an array."
                );
            }

            palettes = data;

            paletteMap = new Map();

            palettes.forEach(function (palette) {
                if (palette && palette.id !== undefined) {
                    paletteMap.set(String(palette.id), palette);
                }
            });

            return palettes;

        })();

        try {
            return await loadingPromise;
        } catch (error) {
            loadingPromise = null;
            throw error;
        }
    }


    /*
     * Return all loaded palettes
     */

    function all() {
        return palettes.slice();
    }


    /*
     * Return a random palette ID
     */

    function random() {

        if (!palettes.length) {
            throw new Error(
                "Pigmentary: Call Pigmentary.fetch() first."
            );
        }

        const index = Math.floor(Math.random() * palettes.length);

        return palettes[index].id;
    }


    /*
     * Get palette by ID
     *
     * Returns:
     * {
     *   id,
     *   name,
     *   filename,
     *   colors: [
     *     { name, hex }
     *   ]
     * }
     */

    function get(id) {

        if (!palettes.length) {
            throw new Error(
                "Pigmentary: Call Pigmentary.fetch() first."
            );
        }

        const palette = paletteMap.get(String(id));

        if (!palette) {
            throw new Error(
                "Pigmentary: Palette not found: " + id
            );
        }

        const colors = extractColors(palette.svg);

        return {
            id: palette.id,
            name: palette.name || "",
            filename: palette.filename || "",
            colors: colors
        };
    }


    /*
     * Extract colour names and HEX values from SVG
     */

    function extractColors(svgText) {

        if (!svgText) {
            return [];
        }

        const parser = new DOMParser();

        const document = parser.parseFromString(
            svgText,
            "image/svg+xml"
        );

        if (document.querySelector("parsererror")) {
            throw new Error(
                "Pigmentary: Invalid SVG markup."
            );
        }

        const groups = document.querySelectorAll(
            ".palette-swatch-group"
        );

        const colors = [];

        groups.forEach(function (group) {

            const hexElement = group.querySelector(
                ".palette-swatch-hex"
            );

            const nameElement = group.querySelector(
                ".palette-swatch-name"
            );

            if (!hexElement) {
                return;
            }

            const hex = hexElement.textContent.trim();
            const name = nameElement
                ? nameElement.textContent.trim()
                : "";

            if (/^#[0-9a-f]{3,8}$/i.test(hex)) {
                colors.push({
                    name: name,
                    hex: hex
                });
            }

        });

        return colors;
    }


    /*
     * Resize SVG while preserving its aspect ratio
     *
     * size:
     * { width: 1200, height: "auto" }
     * { width: "auto", height: 600 }
     * { width: 1200, height: 600 }
     */

    function resizeSVG(svgText, size) {

        if (!size) {
            return svgText;
        }

        const parser = new DOMParser();

        const document = parser.parseFromString(
            svgText,
            "image/svg+xml"
        );

        const svg = document.documentElement;

        if (svg.nodeName.toLowerCase() !== "svg") {
            throw new Error(
                "Pigmentary: Invalid SVG root element."
            );
        }

        let viewBox = svg.getAttribute("viewBox");

        let originalWidth;
        let originalHeight;

        if (viewBox) {

            const values = viewBox
                .trim()
                .split(/[\s,]+/)
                .map(Number);

            originalWidth = values[2];
            originalHeight = values[3];

        } else {

            originalWidth = parseFloat(
                svg.getAttribute("width")
            );

            originalHeight = parseFloat(
                svg.getAttribute("height")
            );

            if (
                !originalWidth ||
                !originalHeight
            ) {
                throw new Error(
                    "Pigmentary: SVG has no usable dimensions."
                );
            }

            viewBox = "0 0 " +
                originalWidth + " " +
                originalHeight;

            svg.setAttribute("viewBox", viewBox);
        }

        const requestedWidth = size.width;
        const requestedHeight = size.height;

        let width = originalWidth;
        let height = originalHeight;

        if (
            requestedWidth !== undefined &&
            requestedWidth !== "auto" &&
            requestedHeight === "auto"
        ) {
            width = Number(requestedWidth);
            height = width * originalHeight / originalWidth;

        } else if (
            requestedHeight !== undefined &&
            requestedHeight !== "auto" &&
            requestedWidth === "auto"
        ) {
            height = Number(requestedHeight);
            width = height * originalWidth / originalHeight;

        } else {

            if (
                requestedWidth !== undefined &&
                requestedWidth !== "auto"
            ) {
                width = Number(requestedWidth);
            }

            if (
                requestedHeight !== undefined &&
                requestedHeight !== "auto"
            ) {
                height = Number(requestedHeight);
            }
        }

        if (
            !Number.isFinite(width) ||
            !Number.isFinite(height) ||
            width <= 0 ||
            height <= 0
        ) {
            throw new Error(
                "Pigmentary: Invalid SVG dimensions."
            );
        }

        svg.setAttribute("width", width);
        svg.setAttribute("height", height);

        return new XMLSerializer().serializeToString(svg);
    }


    /*
     * Convert SVG string to PNG Blob
     */

    function svgToPNG(svgText) {

        return new Promise(function (resolve, reject) {

            const blob = new Blob(
                [svgText],
                { type: "image/svg+xml;charset=utf-8" }
            );

            const url = URL.createObjectURL(blob);
            const image = new Image();

            image.onload = function () {

                try {

                    const canvas = document.createElement("canvas");

                    canvas.width = image.naturalWidth;
                    canvas.height = image.naturalHeight;

                    const context = canvas.getContext("2d");

                    if (!context) {
                        throw new Error(
                            "Pigmentary: Canvas is unavailable."
                        );
                    }

                    context.drawImage(
                        image,
                        0,
                        0,
                        canvas.width,
                        canvas.height
                    );

                    canvas.toBlob(function (pngBlob) {

                        URL.revokeObjectURL(url);

                        if (!pngBlob) {
                            reject(new Error(
                                "Pigmentary: PNG conversion failed."
                            ));
                            return;
                        }

                        resolve(pngBlob);

                    }, "image/png");

                } catch (error) {
                    URL.revokeObjectURL(url);
                    reject(error);
                }
            };

            image.onerror = function () {
                URL.revokeObjectURL(url);

                reject(new Error(
                    "Pigmentary: Unable to load SVG for PNG conversion."
                ));
            };

            image.src = url;
        });
    }


    /*
     * Display palette
     *
     * display(id, "svg", size)
     * display(id, "png", size)
     *
     * SVG returns an SVG string.
     * PNG returns a Blob.
     */

    async function display(id, format = "svg", size) {

        const palette = paletteMap.get(String(id));

        if (!palette) {
            throw new Error(
                "Pigmentary: Palette not found: " + id
            );
        }

        if (!palette.svg) {
            throw new Error(
                "Pigmentary: Palette has no SVG artwork."
            );
        }

        format = String(format).toLowerCase();

        if (format !== "svg" && format !== "png") {
            throw new Error(
                "Pigmentary: Supported formats are svg and png."
            );
        }

        const svg = resizeSVG(palette.svg, size);

        if (format === "svg") {
            return svg;
        }

        return await svgToPNG(svg);
    }


    /*
     * Public API
     */

    return Object.freeze({

        fetch: fetchPalettes,

        all: all,

        random: random,

        get: get,

        display: display

    });

});
