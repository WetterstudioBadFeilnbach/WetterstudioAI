document.addEventListener("DOMContentLoaded", () => {

    console.log("Wetterstudio Bad Feilnbach AI gestartet");

    const karte = document.getElementById("karte");
    const suche = document.getElementById("landkreisSuche");
    const suchErgebnisse = document.getElementById("suchErgebnisse");

    let ausgewaehlt = -1;

    if (!karte) return;

    const map = L.map("karte").setView([51.2, 10.4], 6);
    window.wetterstudioMap = map;

    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            attribution: "&copy; OpenStreetMap"
        }
    ).addTo(map);


    // --------------------------------------------------
    // Wetter laden
    // --------------------------------------------------


    const wetterCache = new Map();
    const laufendeAbfragen = new Map();
    let aktuelleAuswahl = 0;

    function wetterAnzeigen(wetter, landkreis) {
        const setzen = (id, wert) => {
            const element = document.getElementById(id);
            if (element) element.textContent = wert;
        };

        const wert = (zahl, einheit) =>
            typeof zahl === "number" && Number.isFinite(zahl)
                ? `${zahl} ${einheit}`
                : "--";

        setzen("ort", landkreis);
        setzen("temperatur", wert(wetter.temperatur, "\u00b0C"));
        setzen("wind", wert(wetter.wind, "km/h"));
        setzen("boeen", wert(wetter.boeen, "km/h"));
        setzen("regen", wert(wetter.niederschlag, "mm"));
        setzen("luftdruck", wert(wetter.luftdruck, "hPa"));
        setzen("luftfeuchte", wert(wetter.luftfeuchtigkeit, "%"));
        setzen("gefuehlt", wert(wetter.gefuehlt, "\u00b0C"));

        setzen(
            "wettertext",
            wetter.wettertext || "Wetterdaten nicht verf\u00fcgbar"
        );

        const icons = {
            0: "\u2600\ufe0f",
            1: "\ud83c\udf24\ufe0f",
            2: "\ud83c\udf24\ufe0f",
            3: "\u2601\ufe0f",
            45: "\ud83c\udf2b\ufe0f",
            48: "\ud83c\udf2b\ufe0f",
            51: "\ud83c\udf26\ufe0f",
            53: "\ud83c\udf26\ufe0f",
            55: "\ud83c\udf26\ufe0f",
            56: "\ud83c\udf26\ufe0f",
            57: "\ud83c\udf26\ufe0f",
            61: "\ud83c\udf27\ufe0f",
            63: "\ud83c\udf27\ufe0f",
            65: "\ud83c\udf27\ufe0f",
            66: "\ud83c\udf27\ufe0f",
            67: "\ud83c\udf27\ufe0f",
            71: "\u2744\ufe0f",
            73: "\u2744\ufe0f",
            75: "\u2744\ufe0f",
            77: "\u2744\ufe0f",
            80: "\ud83c\udf26\ufe0f",
            81: "\ud83c\udf26\ufe0f",
            82: "\ud83c\udf26\ufe0f",
            95: "\u26c8\ufe0f",
            96: "\u26c8\ufe0f",
            99: "\u26c8\ufe0f"
        };

        setzen(
            "wettericon",
            wetter.wettercode == null
                ? "\u2754"
                : icons[wetter.wettercode] || "\u2754"
        );
    }

    let wetterTimer;
    window.ladeWetter = async function(lat, lon, landkreis) {
        clearTimeout(wetterTimer);
        const auswahl = ++aktuelleAuswahl;

        lat = Number(lat);
        lon = Number(lon);

        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
            return;
        }

        const key = `${lat.toFixed(4)}_${lon.toFixed(4)}`;
        const cached = wetterCache.get(key);

        if (cached && Date.now() - cached.zeit < 900000) {
            wetterAnzeigen(cached.daten, landkreis);
            wetterTimer = setTimeout(() => window.ladeWetter(lat, lon, landkreis), Math.max(1000, 900000 - (Date.now() - cached.zeit)));
            return;
        }

        wetterAnzeigen(
            {wettertext: "Wetter wird geladen..."},
            landkreis
        );

        try {
            if (!laufendeAbfragen.has(key)) {
                const url = `/api/wetter?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&landkreis=${encodeURIComponent(landkreis)}`;

                const anfrage = fetch(url)
                    .then(response => {
                        if (!response.ok) {
                            throw new Error(`HTTP ${response.status}`);
                        }
                        return response.json();
                    })
                    .then(wetter => {
                        if (
                            !wetter ||
                            typeof wetter.temperatur !== "number" ||
                            !Number.isFinite(wetter.temperatur)
                        ) {
                            throw new Error("Ungueltige Wetterdaten");
                        }

                        wetterCache.set(key, {
                            zeit: Date.now(),
                            daten: wetter
                        });

                        while (wetterCache.size > 128) {
                            wetterCache.delete(
                                wetterCache.keys().next().value
                            );
                        }

                        return wetter;
                    })
                    .finally(() => laufendeAbfragen.delete(key));

                laufendeAbfragen.set(key, anfrage);
            }

            const wetter = await laufendeAbfragen.get(key);

            if (auswahl === aktuelleAuswahl) {
                wetterAnzeigen(wetter, landkreis);
                wetterTimer = setTimeout(() => window.ladeWetter(lat, lon, landkreis), 900000);
            }

        } catch (error) {
            if (auswahl === aktuelleAuswahl) {
                wetterAnzeigen(
                    {
                        wettertext:
                            "Wetterdaten vor\u00fcbergehend nicht verf\u00fcgbar"
                    },
                    landkreis
                );
            }

            if (auswahl === aktuelleAuswahl) { wetterTimer = setTimeout(() => window.ladeWetter(lat, lon, landkreis), 120000); }
            console.warn("Wetterabfrage:", error.message);
        }
    };

    // --------------------------------------------------
    // Radar laden
    // --------------------------------------------------

    function ladeRadar() {

        const radar =
            document.getElementById("radarbild");

        if (!radar) return;

        radar.src =
            "https://www.dwd.de/DWD/wetter/radar/radfilm_brd_akt.gif?" +
            new Date().getTime();

    }


    // --------------------------------------------------
    // Deutschlandkarte
    // --------------------------------------------------

    Promise.all([

        fetch("/api/warnungen").then(r => r.json()),
        fetch("/static/geojson/landkreise.geojson").then(r => r.json())

    ])

    .then(([datenWarnungen, geojson]) => {

        const warnungen = datenWarnungen;

        const landkreisIndex = [];


        // --------------------------------------------------
        // Warnung für Landkreis suchen
        // --------------------------------------------------

        function normalisiereName(name) {

            return (name || "")
                .trim()
                .toLowerCase()
                .replace(
                    /^(kreis|landkreis|stadt|kreisfreie stadt)\s+/i,
                    ""
                )
                .replace(/\s+/g, " ")
                .trim();

        }


        function findeWarnung(landkreis) {

            const regionName =
                normalisiereName(landkreis);

            return Object.values(warnungen)
                .flat()
                .find(w =>
                    w.regionName &&
                    normalisiereName(w.regionName) === regionName
                );

        }


        function findeWarnungen(landkreis) {

            const regionName =
                normalisiereName(landkreis);

            return Object.values(warnungen)
                .flat()
                .filter(w =>
                    w.regionName &&
                    normalisiereName(w.regionName) === regionName
                );

        }


        function formatiereZeit(zeit) {

            if (!zeit) {
                return "Keine Zeitangabe";
            }

            return new Date(zeit).toLocaleString(
                "de-DE",
                {
                    dateStyle: "short",
                    timeStyle: "short"
                }
            );

        }


        // --------------------------------------------------
        // Einheitliches Warnungs-Popup
        // --------------------------------------------------

        window.zeigeWarnungen = function zeigeWarnungen(
            warnungenFuerGebiet,
            latlng,
            gebiet
        ) {

            if (
                !warnungenFuerGebiet ||
                !warnungenFuerGebiet.length
            ) {
                return;
            }

            const inhalt =
                warnungenFuerGebiet.map(w => `

                    <div style="
                        margin-bottom: 12px;
                        padding-bottom: 10px;
                        border-bottom: 1px solid #ddd;
                    ">

                        <div style="
                            font-size: 18px;
                            font-weight: 700;
                            margin-bottom: 6px;
                        ">

                            ${w.symbol || "⚠️"}
                            ${w.headline || w.event || "Warnung"}

                        </div>

                        <div>

                            <strong>
                                ${w.event || "Keine Bezeichnung"}
                            </strong>

                        </div>

                        <div style="
                            font-size: 12px;
                            margin-top: 6px;
                        ">

                            <strong>Von:</strong>
                            ${formatiereZeit(w.start)}

                            <br>

                            <strong>Bis:</strong>
                            ${formatiereZeit(w.end)}

                        </div>

                    </div>

                `).join("");


            L.popup({
                maxWidth: 420
            })

            .setLatLng(latlng)

            .setContent(`

                <div>

                    <strong>${gebiet}</strong>

                    <div style="
                        margin-top: 10px;
                    ">

                        ${inhalt}

                    </div>

                </div>

            `)

            .openOn(map);

        }


        // --------------------------------------------------
        // Warnsymbole
        // --------------------------------------------------

        const warnsymbolLayer =
            L.layerGroup();


        // --------------------------------------------------
        // Landkreis-Karte
        // --------------------------------------------------

        const geojsonLayer =
            L.geoJSON(geojson, {

                style: function(feature) {

                    const landkreis =
                        feature.properties.NAME_3 ||
                        feature.properties.NAME ||
                        "Unbekannt";

                    const warnung =
                        findeWarnung(landkreis);

                    let farbe = "#7cbf5b";

                    if (warnung) {

                        switch (warnung.level) {

                            case 2:
                                farbe = "#ffd400";
                                break;

                            case 3:
                                farbe = "#ff9900";
                                break;

                            case 4:
                                farbe = "#ff0000";
                                break;

                            case 5:
                                farbe = "#b300ff";
                                break;

                        }

                    }

                    return {
                        color: farbe,
                        weight: 1,
                        fillColor: farbe,
                        fillOpacity: 0.08
                    };

                },


                onEachFeature: function(
                    feature,
                    layer
                ) {

                    const landkreis =
                        feature.properties.NAME_3 ||
                        feature.properties.NAME ||
                        "Unbekannt";

                    const warnung =
                        findeWarnung(landkreis);


                    // --------------------------------------------------
                    // Warnsymbol
                    // --------------------------------------------------

                    if (
                        warnung &&
                        warnung.symbol
                    ) {

                        const mitte =
                            layer.getBounds().getCenter();

                        const symbolIcon =
                            L.divIcon({

                                className:
                                    "warnsymbol-marker",

                                html: `

                                    <div style="
                                        font-size: 28px;
                                        line-height: 28px;
                                        text-align: center;
                                        filter: drop-shadow(
                                            0 1px 2px rgba(0,0,0,0.5)
                                        );
                                    ">

                                        ${warnung.symbol}

                                    </div>

                                `,

                                iconSize: [32, 32],
                                iconAnchor: [16, 16]

                            });


                        L.marker(
                            mitte,
                            {
                                icon: symbolIcon,
                                interactive: true
                            }
                        )

                        .bindTooltip(
                            `${warnung.symbol} ${warnung.event}`,
                            {
                                direction: "top",
                                offset: [0, -15]
                            }
                        )

                        .on("click", function(e) {

                            const wetterMitte = layer.getBounds().getCenter(); window.ladeWetter(wetterMitte.lat, wetterMitte.lng, landkreis);
                            let warnungenFuerGebiet =
                                findeWarnungen(landkreis);

                            if (
                                warnungenFuerGebiet.length === 0 &&
                                warnung
                            ) {

                                warnungenFuerGebiet =
                                    [warnung];

                            }

                            zeigeWarnungen(
                                warnungenFuerGebiet,
                                e.latlng,
                                landkreis
                            );

                        })

                        .addTo(warnsymbolLayer);

                    }


                    // --------------------------------------------------
                    // Landkreis-Tooltip
                    // --------------------------------------------------

                    layer.bindTooltip(
                        landkreis,
                        {
                            sticky: false,
                            permanent: false
                        }
                    );


                    // --------------------------------------------------
                    // Mouseover
                    // --------------------------------------------------

                    layer.on(
                        "mouseover",
                        function() {

                            this.setStyle({
                                weight: 4,
                                color: "#ffffff",
                                fillColor: "#ffffff",
                                fillOpacity: 0.35
                            });

                        }
                    );


                    // --------------------------------------------------
                    // Mouseout
                    // --------------------------------------------------

                    layer.on(
                        "mouseout",
                        function() {

                            geojsonLayer.resetStyle(this);

                        }
                    );
                    // --------------------------------------------------
                    // Klick auf Landkreis / Warnfläche
                    // --------------------------------------------------

                    layer.on(
                        "click",
                        function(e) {

                            const mitte =
                                layer
                                    .getBounds()
                                    .getCenter();
                            window.ladeWetter(mitte.lat, mitte.lng, landkreis);

                            // Popup direkt mit der Warnung öffnen,
                            // die diese Warnfläche erzeugt hat.
                            const popupWarnungen =
                                warnung ? [warnung] : [];

                            if (popupWarnungen.length > 0) {

                                zeigeWarnungen(
                                    popupWarnungen,
                                    e.latlng || mitte,
                                    landkreis
                                );

                            } else {

                                layer.openTooltip();

                            }

                        }
                    );


                    // --------------------------------------------------
                    // Landkreis für Suche merken
                    // --------------------------------------------------

                    landkreisIndex.push({
                        name: landkreis,
                        layer: layer
                    });

                }

            });


        // --------------------------------------------------
        // Karte hinzufügen
        // --------------------------------------------------

        geojsonLayer.addTo(map);
        initSearch(map, geojsonLayer, suche, suchErgebnisse);
        warnsymbolLayer.addTo(map);

        console.log(
            "Deutschlandkarte eingebunden"
        );

        console.log(
            "Warnsymbole eingebunden"
        );

    })

    .catch(error => {

        console.error(
            "Fehler beim Laden der Deutschlandkarte:",
            error
        );

    });


    // --------------------------------------------------
    // Start
    // --------------------------------------------------

    ladeRadar();

    ladeWetter(
        47.7868,
        12.0094,
        "Bad Feilnbach"
    );

    setInterval(
        ladeRadar,
        120000
    );

});

