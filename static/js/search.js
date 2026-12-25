function initSearch(map, geojsonLayer, suche, suchErgebnisse) {
    if (!suche || !suchErgebnisse || suche.dataset.ortssucheAktiv) return;
    suche.dataset.ortssucheAktiv = "1";

    const norm = s => String(s || "").toLowerCase()
        .replace(/ä/g,"ae").replace(/ö/g,"oe")
        .replace(/ü/g,"ue").replace(/ß/g,"ss")
        .normalize("NFD").replace(/[\u0300-\u036f]/g,"")
        .trim();

    const kreise = [];
    geojsonLayer.eachLayer(layer => {
        const p = layer.feature.properties;
        const name = p.NAME_3 || p.NAME || "";
        if (name && layer.getBounds) {
            kreise.push({name, key:norm(name), layer, detail:"Landkreis / Kreisgebiet"});
        }
    });

    let ortePromise;
    let timer;
    let generation = 0;
    let treffer = [];
    let marker;

    function ladeOrte() {
        if (!ortePromise) {
            ortePromise = fetch("/static/geojson/ortssuche_de.json?v=1")
                .then(r => {
                    if (!r.ok) throw new Error("Ortsdaten nicht verfuegbar");
                    return r.json();
                })
                .then(rows => rows.map(r => ({
                    name:r[0], lat:r[1], lon:r[2],
                    detail:r[3], population:r[4],
                    key:norm(r[0]), alias:norm(r[5])
                })))
                .catch(e => {
                    ortePromise = null;
                    throw e;
                });
        }
        return ortePromise;
    }

    function schliessen() {
        generation++;
        clearTimeout(timer);
        suchErgebnisse.style.display = "none";
    }

    function waehlen(eintrag) {
        schliessen();
        suche.value = eintrag.name;

        if (marker) {
            map.removeLayer(marker);
            marker = null;
        }

        if (eintrag.layer) {
            const bounds = eintrag.layer.getBounds();
            const mitte = bounds.getCenter();
            map.flyToBounds(bounds,{padding:[40,40],duration:1.2});
            window.ladeWetter(mitte.lat,mitte.lng,eintrag.name);
        } else {
            map.flyTo([eintrag.lat,eintrag.lon],12,{duration:1.2});
            const label = document.createElement("span");
            label.textContent = eintrag.name;
            marker = L.marker([eintrag.lat,eintrag.lon])
                .addTo(map).bindPopup(label).openPopup();
            window.ladeWetter(eintrag.lat,eintrag.lon,eintrag.name);
        }
    }

    function anzeigen(liste, hinweis) {
        suchErgebnisse.replaceChildren();
        suchErgebnisse.style.display = "block";
        treffer = liste;

        if (!liste.length || hinweis) {
            const info = document.createElement("div");
            info.className = "suchTreffer";
            info.textContent = hinweis || "Keine passenden Orte gefunden";
            suchErgebnisse.appendChild(info);
        }

        liste.forEach(eintrag => {
            const div = document.createElement("div");
            div.className = "suchTreffer";
            div.tabIndex = 0;
            div.setAttribute("role","button");
            div.textContent = eintrag.name + " - " + eintrag.detail
                + (eintrag.layer ? "" : " (" + eintrag.lat.toFixed(3)
                + ", " + eintrag.lon.toFixed(3) + ")");
            div.onclick = () => waehlen(eintrag);
            div.onkeydown = e => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    waehlen(eintrag);
                }
            };
            suchErgebnisse.appendChild(div);
        });
    }

    async function suchen() {
        const nr = ++generation;
        const text = norm(suche.value);
        if (text.length < 2) {
            schliessen();
            return;
        }

        const passt = r => r.key.includes(text)
            || (r.alias || "").includes(text);
        const rang = r => r.key === text ? 0
            : r.key.startsWith(text) ? 1 : 2;
        const sortieren = (a,b) => rang(a)-rang(b)
            || (b.population || 0)-(a.population || 0)
            || a.name.localeCompare(b.name,"de");

        const kreisTreffer = kreise.filter(passt).sort(sortieren).slice(0,8);

        anzeigen(kreisTreffer,"Ortsdaten werden geladen ...");

        try {
            const orte = await ladeOrte();
            if (nr !== generation) return;
            const ortTreffer = orte.filter(passt).sort(sortieren).slice(0,20);
            anzeigen([...ortTreffer,...kreisTreffer]);
        } catch(e) {
            if (nr !== generation) return;
            anzeigen(kreisTreffer,"Ortsdaten momentan nicht verfuegbar");
        }
    }

    suche.addEventListener("input",() => {
        generation++;
        treffer = [];
        clearTimeout(timer);
        suchErgebnisse.replaceChildren();
        suchErgebnisse.style.display = "none";
        timer = setTimeout(suchen,180);
    });

    suche.addEventListener("keydown",e => {
        if (e.key === "Escape") schliessen();
        if (e.key === "Enter") {
            e.preventDefault();
            if (treffer.length === 1) waehlen(treffer[0]);
            else {
                clearTimeout(timer);
                suchen();
            }
        }
    });

    document.addEventListener("click",e => {
        if (!suche.contains(e.target) && !suchErgebnisse.contains(e.target)) {
            schliessen();
        }
    });
}