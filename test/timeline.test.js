import assert from "node:assert/strict";
import test from "node:test";
import json from "@rollup/plugin-json";
import {rollup} from "rollup";
import xss from "xss";

const {FilterXSS} = xss;

globalThis.localStorage = {getItem: () => "en"};

const {renderTimeline} = await loadTimelineModule();

const stayElements = [
    "div", "div", "div", "div", "div", "ha-icon", "div", "div", "div", "div", "div", "div",
];
const moveElements = [
    "div", "div", "div", "div", "div", "div", "div", "ha-icon", "div", "span", "div", "div",
];

test("stay icon punctuation remains one icon attribute", () => {
    const icon = "mdi:home \"R&D\" <east>";
    const markup = renderTimeline([staySegment({zoneIcon: icon})], {language: "en"}, {});
    const parsed = inspectMarkup(markup);

    assert.deepEqual(parsed.elements, stayElements);
    assert.deepEqual(parsed.entryTypes, ["stay"]);
    assert.deepEqual(parsed.entryIndexes, ["0"]);
    assertIcon(parsed, "stay-icon", icon);
});

test("movement icon punctuation remains one icon attribute", () => {
    const icon = "mdi:walk \"R&D\" <east>";
    const markup = renderTimeline([moveSegment({activityIcon: icon})], {language: "en"}, {});
    const parsed = inspectMarkup(markup);

    assert.deepEqual(parsed.elements, moveElements);
    assert.deepEqual(parsed.entryTypes, ["move"]);
    assert.deepEqual(parsed.entryIndexes, ["0", "0"]);
    assertIcon(parsed, "move-icon", icon);
});

test("valid stay and movement icons render unchanged", () => {
    const markup = renderTimeline([
        staySegment({zoneIcon: "mdi:home"}),
        moveSegment({activityIcon: "mdi:walk"}),
    ], {language: "en"}, {});
    const parsed = inspectMarkup(markup);

    assert.deepEqual(iconValues(parsed), ["mdi:home", "mdi:walk"]);
    assert.deepEqual(iconClasses(parsed), ["stay-icon", "move-icon"]);
});

test("missing stay and movement icons render fallbacks", () => {
    const markup = renderTimeline([staySegment(), moveSegment()], {language: "en"}, {});
    const parsed = inspectMarkup(markup);

    assert.deepEqual(iconValues(parsed), ["mdi:map-marker", "mdi:chart-line-variant"]);
    assert.deepEqual(iconClasses(parsed), ["stay-icon", "move-icon"]);
});

async function loadTimelineModule() {
    const bundle = await rollup({
        input: new URL("../src/timeline.js", import.meta.url).pathname,
        plugins: [
            {
                name: "timeline-test-dependencies",
                resolveId(source) {
                    if (source === "custom-card-helpers") return "\0custom-card-helpers";
                    if (source.endsWith("/compute-color")) return "\0compute-color";
                },
                load(id) {
                    if (id === "\0custom-card-helpers") return "export const formatTime = () => '12:00';";
                    if (id === "\0compute-color") return "export const computeCssColor = (color) => color;";
                },
            },
            json(),
        ],
    });
    const {output} = await bundle.generate({format: "es"});
    await bundle.close();
    const source = Buffer.from(output[0].code).toString("base64");
    return import(`data:text/javascript;base64,${source}`);
}

function inspectMarkup(markup) {
    const elements = [];
    const attributes = [];
    const filter = new FilterXSS({
        whiteList: {
            div: ["class", "data-segment-index", "data-segment-type"],
            "ha-icon": ["class", "icon"],
            span: ["class"],
        },
        onTag(tag, _html, options) {
            if (!options.isClosing) elements.push(tag);
        },
        onTagAttr(tag, name, value) {
            attributes.push({tag, name, value});
        },
    });
    filter.process(markup);
    return {
        attributes,
        elements,
        entryIndexes: attributeValues(attributes, "div", "data-segment-index"),
        entryTypes: attributeValues(attributes, "div", "data-segment-type"),
    };
}

function assertIcon(parsed, expectedClass, expectedIcon) {
    const attributes = parsed.attributes.filter(({tag}) => tag === "ha-icon");
    assert.deepEqual(attributes.map(({name}) => name), ["class", "icon"]);
    assert.deepEqual(iconClasses(parsed), [expectedClass]);
    assert.deepEqual(iconValues(parsed), [expectedIcon]);
}

function iconClasses(parsed) {
    return attributeValues(parsed.attributes, "ha-icon", "class");
}

function iconValues(parsed) {
    return attributeValues(parsed.attributes, "ha-icon", "icon").map(decodeAttribute);
}

function attributeValues(attributes, tag, name) {
    return attributes.filter((attribute) => attribute.tag === tag && attribute.name === name)
        .map(({value}) => value);
}

function decodeAttribute(value) {
    return value.replaceAll("&quot;", "\"").replaceAll("&lt;", "<").replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&");
}

function staySegment(overrides = {}) {
    return {
        type: "stay", start: new Date(0), end: new Date(60000), durationMs: 60000, zoneName: "Home", ...overrides,
    };
}

function moveSegment(overrides = {}) {
    return {
        type: "move", start: new Date(0), end: new Date(60000), durationMs: 60000, distanceM: 100,
        activityName: "walking", ...overrides,
    };
}
