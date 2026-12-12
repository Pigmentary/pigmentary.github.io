
/*!
 * Pigmentary.js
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
     * FETCH
     * Load palette JSON.
     *
     * Options:
     * { url: "custom URL", refresh: true }
     */

    async function fetchPalettes(options = {}) {

        if (typeof options === "string") {
            options = { url: options };
        }

        const requestedURL = options.url || DEFAULT_DATA_URL;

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
                    "Pigmentary: Unable to fetch palettes. HTTP " +
                    response.status
                );
            }

            const data = await response.json();

            if (!Array.isArray(data)) {
                throw new Error(
                    "Pigmentary: Invalid palette JSON."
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
     * ALL
     * Return all loaded palettes.
     */

    function all() {
        return palettes.slice();
    }


    /*
     * RANDOM
     * Return a random palette ID.
     */

    function random() {

        if (!palettes.length) {
            throw new Error(
                "Pigmentary: Call fetch() first."
            );
        }

        const index = Math.floor(Math.random() * palettes.length);

        return palettes[index].id;
    }


    /*
     * GET
     * Return palette information and colour array.
     */

    function get(id) {

        if (!palettes.length) {
            throw new Error(
                "Pigmentary: Call fetch() first."
            );
        }

        const palette = paletteMap.get(String(id));

        if (!palette) {
            throw new Error(
                "Pigmentary: Palette not found: " + id
            );
        }

        return {
            id: palette.id,
            name: palette.name || "",
            filename: palette.filename || "",
            colors: extractColors(palette.svg)
        };
    }


    /*
     * EXTRACT COLORS
     * Extract colour names and HEX values from original SVG.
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
     * RESIZE SVG
     * Preserve aspect ratio when one dimension is auto.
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
                "Pigmentary: Invalid SVG root."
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

            if (!originalWidth || !originalHeight) {
                throw new Error(
                    "Pigmentary: SVG dimensions unavailable."
                );
            }

            svg.setAttribute(
                "viewBox",
                "0 0 " + originalWidth + " " + originalHeight
            );
        }

        let width = originalWidth;
        let height = originalHeight;

        if (
            size.width !== undefined &&
            size.width !== "auto" &&
            size.height === "auto"
        ) {

            width = Number(size.width);
            height = width * originalHeight / originalWidth;

        } else if (
            size.height !== undefined &&
            size.height !== "auto" &&
            size.width === "auto"
        ) {

            height = Number(size.height);
            width = height * originalWidth / originalHeight;

        } else {

            if (size.width !== undefined && size.width !== "auto") {
                width = Number(size.width);
            }

            if (size.height !== undefined && size.height !== "auto") {
                height = Number(size.height);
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
     * HEX SVG
     * Generate a new SVG:
     * One colour per row.
     * Colour rectangle on the left.
     * Colour name and HEX code on the right.
     */

    function createHexSVG(colors, size) {

        if (!colors.length) {
            throw new Error(
                "Pigmentary: No colours available."
            );
        }

        const width = Number(size?.width) || 600;

        const padding = 24;
        const swatchWidth = 76;
        const swatchHeight = 36;
        const rowHeight = 64;
        const gap = 4;

        const height =
            padding * 2 +
            colors.length * rowHeight;

        const textX = padding + swatchWidth + 20;

        let rows = "";

        colors.forEach(function (color, index) {

            const y = padding + index * rowHeight;

            const hex = escapeXML(color.hex);
            const name = escapeXML(color.name);

            rows += `
                <g>
                    <rect
                        x="${padding}"
                        y="${y}"
                        width="${swatchWidth}"
                        height="${swatchHeight}"
                        rx="4"
                        fill="${hex}"
                    />

                    <text
                        x="${textX}"
                        y="${y + 15}"
                        font-family="Arial, sans-serif"
                        font-size="13"
                        fill="#555555"
                    >${name}</text>

                    <text
                        x="${textX}"
                        y="${y + 34}"
                        font-family="Arial, sans-serif"
                        font-size="15"
                        font-weight="bold"
                        fill="#222222"
                    >${hex}</text>
                </g>
            `;
        });

        return `
            <svg
                xmlns="http://www.w3.org/2000/svg"
                width="${width}"
                height="${height}"
                viewBox="0 0 ${width} ${height}"
            >
                <rect
                    width="100%"
                    height="100%"
                    fill="#ffffff"
                />

                ${rows}
            </svg>
        `.trim();
    }


    /*
     * ESCAPE XML
     */

    function escapeXML(value) {

        return String(value || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&apos;");
    }


    /*
     * SVG TO PNG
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
                            "Pigmentary: Canvas unavailable."
                        );
                    }

                    context.drawImage(image, 0, 0);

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
                    "Pigmentary: Unable to load SVG."
                ));
            };

            image.src = url;
        });
    }


    /*
     * DISPLAY
     *
     * display(id, "svg", size)
     * display(id, "png", size)
     * display(id, "hex", size)
     *
     * svg = Original palette artwork
     * png = Original artwork as PNG Blob
     * hex = New one-colour-per-row SVG
     */

    async function display(id, format = "svg", size) {

        const palette = paletteMap.get(String(id));

        if (!palette) {
            throw new Error(
                "Pigmentary: Palette not found: " + id
            );
        }

        format = String(format).toLowerCase();

        if (!["svg", "png", "hex"].includes(format)) {
            throw new Error(
                "Pigmentary: Supported formats are svg, png and hex."
            );
        }

        let svg;

        if (format === "hex") {

            const colors = extractColors(palette.svg);

            svg = createHexSVG(colors, size);

        } else {

            if (!palette.svg) {
                throw new Error(
                    "Pigmentary: Palette has no SVG artwork."
                );
            }

            svg = resizeSVG(palette.svg, size);
        }

        if (format === "svg" || format === "hex") {
            return svg;
        }

        return await svgToPNG(svg);
    }


    /*
     * PUBLIC API
     */

    return Object.freeze({

        fetch: fetchPalettes,

        all: all,

        random: random,

        get: get,

        display: display

    });

});
