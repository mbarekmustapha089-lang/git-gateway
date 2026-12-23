import React from 'react';

type LegalPageType = 'impressum' | 'datenschutz' | 'agb' | 'widerruf';

const titles: Record<LegalPageType, string> = {
  impressum: 'Impressum',
  datenschutz: 'Datenschutzerklärung',
  agb: 'Allgemeine Geschäftsbedingungen',
  widerruf: 'Widerrufsbelehrung'
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="mb-8">
    <h2 className="text-lg font-bold text-slate-900 mb-3">{title}</h2>
    <div className="space-y-3 text-sm leading-7 text-slate-700">{children}</div>
  </section>
);

export const LegalPage: React.FC<{ type: LegalPageType }> = ({ type }) => {
  const title = titles[type];
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-950 text-white py-6">
        <div className="max-w-4xl mx-auto px-5 flex items-center justify-between gap-4">
          <a href="/" className="font-black tracking-wide">TH SPORTWELT</a>
          <a href="/" className="text-sm text-emerald-300 hover:text-white">Zurück zum Shop</a>
        </div>
      </header>
      <article className="max-w-4xl mx-auto px-5 py-12">
        <h1 className="text-3xl sm:text-4xl font-black mb-10">{title}</h1>

        {type === 'impressum' && <>
          <Section title="Angaben gemäß § 5 DDG">
            <p><strong>Fatih Akmese</strong><br />TH SPORTWELT<br />Happinger Str. 77<br />83026 Rosenheim<br />Deutschland</p>
            <p>Telefon: +49 176 57940581<br />E-Mail: info@thsportwelt.de</p>
            <p>Umsatzsteuer-Identifikationsnummer gemäß § 27a Umsatzsteuergesetz: DE463589359</p>
          </Section>
          <Section title="Verantwortlich für den Inhalt">
            <p>Fatih Akmese, Anschrift wie oben.</p>
          </Section>
          <Section title="Streitbeilegung">
            <p>Die Europäische Kommission stellt eine Plattform zur Online-Streitbeilegung (OS-Plattform) bereit. Die OS-Plattform wurde zum 20. Juli 2025 eingestellt.</p>
            <p>Wir sind weder verpflichtet noch bereit, an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p>
          </Section>
          <Section title="Hinweis zum Handelsregister">
            <p>Es werden derzeit keine Handelsregisterangaben veröffentlicht, da eine Eintragung und eine Registernummer nicht verlässlich bestätigt wurden.</p>
          </Section>
        </>}

        {type === 'datenschutz' && <>
          <Section title="1. Verantwortlicher">
            <p>Verantwortlich für die Verarbeitung personenbezogener Daten auf dieser Website ist:</p>
            <p>Fatih Akmese – TH SPORTWELT<br />Happinger Str. 77, 83026 Rosenheim, Deutschland<br />E-Mail: info@thsportwelt.de<br />Telefon: +49 176 57940581</p>
          </Section>
          <Section title="2. Allgemeine Hinweise">
            <p>Wir verarbeiten personenbezogene Daten nur, soweit dies zur Bereitstellung dieser Website, zur Bearbeitung von Anfragen und Bestellungen oder aufgrund einer gesetzlichen Verpflichtung erforderlich ist. Rechtsgrundlagen sind insbesondere Art. 6 Abs. 1 lit. b, c und f DSGVO sowie – soweit eine Einwilligung erforderlich ist – Art. 6 Abs. 1 lit. a DSGVO.</p>
          </Section>
          <Section title="3. Hosting und Server-Protokolle">
            <p>Beim Aufruf der Website verarbeitet der Hosting-Anbieter technisch erforderliche Verbindungsdaten (z. B. IP-Adresse, Zeitpunkt des Zugriffs, aufgerufene Seite, Browser- und Geräteinformationen), um die Website auszuliefern und die Sicherheit und Stabilität zu gewährleisten. Diese Daten werden in Server-Logfiles verarbeitet. Die konkrete Speicherdauer richtet sich nach den Vorgaben des Hosting-Anbieters und den Sicherheitsanforderungen.</p>
            <p>Der Hosting-Anbieter und dessen Kontaktdaten müssen in dieser Erklärung anhand des tatsächlich verwendeten Hosting-Vertrags ergänzt werden.</p>
          </Section>
          <Section title="4. Kontaktaufnahme und Bestellungen">
            <p>Wenn Sie uns per E-Mail, Telefon oder über die Bestellfunktionen kontaktieren, verarbeiten wir die von Ihnen mitgeteilten Daten (z. B. Name, Kontaktdaten, Liefer- und Rechnungsanschrift sowie Bestell- und Produktangaben), um Ihre Anfrage zu beantworten, den Vertrag durchzuführen und gesetzliche Pflichten zu erfüllen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b und c DSGVO.</p>
          </Section>
          <Section title="5. Zahlungsabwicklung über Stripe">
            <p>Für Kartenzahlungen wird der Zahlungsdienst Stripe eingesetzt. Die zur Zahlungsabwicklung erforderlichen Zahlungs- und Transaktionsdaten werden an Stripe übermittelt. Die Eingabe der Kartendaten erfolgt über von Stripe bereitgestellte Zahlungselemente; wir erhalten grundsätzlich keine vollständigen Kartendaten. Die Verarbeitung durch Stripe erfolgt nach den Datenschutzbestimmungen des Zahlungsdienstleisters. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.</p>
            <p>Weitere Informationen finden Sie in den Datenschutzinformationen von Stripe unter <a className="text-emerald-700 underline" href="https://stripe.com/de/privacy" target="_blank" rel="noreferrer">stripe.com/de/privacy</a>.</p>
          </Section>
          <Section title="6. Firebase">
            <p>Die technische Anwendung verwendet Komponenten des Dienstes Firebase. Soweit dabei personenbezogene Daten verarbeitet werden, kann dies insbesondere technische Nutzungs- und Authentifizierungsdaten betreffen. Umfang und Zweck richten sich nach den tatsächlich aktivierten Firebase-Diensten und deren Konfiguration. Die konkrete Firebase-Konfiguration und die eingesetzten Funktionen sind vor Veröffentlichung zu prüfen.</p>
            <p>Informationen zum Datenschutz bei Google finden Sie unter <a className="text-emerald-700 underline" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">policies.google.com/privacy</a>.</p>
          </Section>
          <Section title="7. Google Fonts">
            <p>Diese Website bindet Schriftarten von Google Fonts ein. Beim Laden der Schriftarten kann Ihr Browser eine Verbindung zu Servern von Google herstellen; dabei kann insbesondere Ihre IP-Adresse übermittelt werden. Die Einbindung ist vor Veröffentlichung datenschutzrechtlich zu prüfen. Informationen finden Sie in den Datenschutzhinweisen von Google.</p>
          </Section>
          <Section title="8. Warenkorb und Merkliste">
            <p>Die Website speichert Warenkorb und Merkliste lokal im Speicher Ihres Browsers (localStorage), damit die ausgewählten Produkte bei der Nutzung des Shops erhalten bleiben. Diese Speicherung dient der gewünschten Shop-Funktionalität und wird nicht für Werbe- oder Analysezwecke verwendet.</p>
          </Section>
          <Section title="9. Cookies und Reichweitenmessung">
            <p>Nach der derzeit bekannten Konfiguration ist Google Analytics nicht eingerichtet. Es werden daher auf dieser Grundlage keine Google-Analytics-Nutzungsprofile erstellt. Ob weitere Cookies oder vergleichbare Technologien durch Hosting-, Zahlungs- oder eingebundene Dienste gesetzt werden, ist anhand der produktiven Konfiguration zu überprüfen. Nicht erforderliche Technologien dürfen erst nach einer wirksamen Einwilligung eingesetzt werden.</p>
          </Section>
          <Section title="10. Speicherdauer und Ihre Rechte">
            <p>Wir speichern personenbezogene Daten nur so lange, wie es für die jeweiligen Zwecke erforderlich ist oder gesetzliche Aufbewahrungspflichten bestehen. Sie haben im Rahmen der gesetzlichen Voraussetzungen Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch sowie das Recht, eine erteilte Einwilligung mit Wirkung für die Zukunft zu widerrufen.</p>
            <p>Sie haben außerdem das Recht, sich bei einer Datenschutzaufsichtsbehörde zu beschweren.</p>
          </Section>
          <Section title="11. Aktualität">
            <p>Diese Datenschutzerklärung muss vor Veröffentlichung mit den tatsächlich eingesetzten Hosting-, Firebase- und Zahlungsdienst-Konfigurationen abgeglichen und gegebenenfalls ergänzt werden.</p>
          </Section>
        </>}

        {type === 'agb' && <>
          <Section title="1. Geltungsbereich">
            <p>Diese Allgemeinen Geschäftsbedingungen gelten für Bestellungen von Verbrauchern und Unternehmern über den Online-Shop TH SPORTWELT, betrieben von Fatih Akmese, Happinger Str. 77, 83026 Rosenheim.</p>
          </Section>
          <Section title="2. Vertragsschluss">
            <p>Die Darstellung der Produkte im Online-Shop stellt kein rechtlich bindendes Angebot dar, sondern eine Aufforderung zur Abgabe einer Bestellung. Mit Absenden der Bestellung geben Sie ein verbindliches Angebot ab. Ein Vertrag kommt zustande, wenn wir die Bestellung ausdrücklich annehmen oder die Ware versenden.</p>
          </Section>
          <Section title="3. Preise und Zahlung">
            <p>Alle im Shop angezeigten Preise verstehen sich in Euro und enthalten die gesetzliche Umsatzsteuer, soweit diese ausgewiesen wird. Die verfügbaren Zahlungsarten werden im Bestellprozess angezeigt. Kartenzahlungen werden über den eingebundenen Zahlungsdienstleister Stripe abgewickelt.</p>
          </Section>
          <Section title="4. Versandkosten und Lieferung">
            <p>Für Lieferungen innerhalb Deutschlands berechnen wir 4,95 € Versandkosten. Ab einem Warenwert von 50,00 € liefern wir innerhalb Deutschlands versandkostenfrei. Für Lieferungen in andere EU-Mitgliedstaaten berechnen wir pauschal 9,90 € Versandkosten.</p>
            <p>Die voraussichtliche Lieferzeit beträgt bei Standardprodukten 4–8 Werktage. Bei individuell bedruckten oder personalisierten Produkten beträgt sie in der Regel 14–21 Werktage. Die Frist beginnt nach Vertragsschluss und – soweit Vorkasse vereinbart ist – nach Zahlungseingang.</p>
          </Section>
          <Section title="5. Personalisierte Produkte">
            <p>Bei Produkten, die nach Kundenspezifikation angefertigt oder eindeutig auf persönliche Bedürfnisse zugeschnitten werden (z. B. mit individuell gewähltem Namen, Nummern oder Logos), ist der Kunde dafür verantwortlich, die übermittelten Angaben und Dateien vor Abschluss der Bestellung sorgfältig zu prüfen. Der gesetzliche Ausschluss des Widerrufsrechts kann für solche Waren nach § 312g Abs. 2 Nr. 1 BGB gelten. Ob ein Produkt darunter fällt, richtet sich nach seiner konkreten Ausgestaltung.</p>
          </Section>
          <Section title="6. Eigentumsvorbehalt">
            <p>Die Ware bleibt bis zur vollständigen Bezahlung unser Eigentum.</p>
          </Section>
          <Section title="7. Mängelhaftung">
            <p>Es gelten die gesetzlichen Rechte bei Mängeln. Gegenüber Verbrauchern werden diese Rechte durch diese AGB nicht eingeschränkt.</p>
          </Section>
          <Section title="8. Streitbeilegung und Schlussbestimmungen">
            <p>Wir sind weder verpflichtet noch bereit, an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen. Es gilt deutsches Recht unter Wahrung zwingender Verbraucherschutzvorschriften des Staates, in dem ein Verbraucher seinen gewöhnlichen Aufenthalt hat.</p>
          </Section>
        </>}

        {type === 'widerruf' && <>
          <Section title="Widerrufsrecht">
            <p>Verbraucher haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.</p>
            <p>Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag, an dem Sie oder ein von Ihnen benannter Dritter, der nicht Beförderer ist, die Waren in Besitz genommen haben.</p>
            <p>Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (Fatih Akmese – TH SPORTWELT, Happinger Str. 77, 83026 Rosenheim, Deutschland, E-Mail: info@thsportwelt.de, Telefon: +49 176 57940581) mittels einer eindeutigen Erklärung (z. B. per Brief oder E-Mail) über Ihren Entschluss informieren, diesen Vertrag zu widerrufen. Sie können dafür das Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.</p>
            <p>Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung vor Ablauf der Widerrufsfrist absenden.</p>
          </Section>
          <Section title="Folgen des Widerrufs">
            <p>Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, einschließlich der Lieferkosten (mit Ausnahme zusätzlicher Kosten, die sich daraus ergeben, dass Sie eine andere Art der Lieferung als die von uns angebotene günstigste Standardlieferung gewählt haben), unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf bei uns eingegangen ist. Wir können die Rückzahlung verweigern, bis wir die Waren wieder zurückerhalten haben oder bis Sie den Nachweis erbracht haben, dass Sie die Waren zurückgesandt haben.</p>
            <p>Sie haben die Waren unverzüglich und in jedem Fall spätestens binnen vierzehn Tagen ab dem Tag, an dem Sie uns über den Widerruf unterrichten, an uns zurückzusenden oder zu übergeben. Sie tragen die unmittelbaren Kosten der Rücksendung der Waren.</p>
            <p>Für einen etwaigen Wertverlust der Waren müssen Sie nur aufkommen, wenn dieser Wertverlust auf einen zur Prüfung von Beschaffenheit, Eigenschaften und Funktionsweise der Waren nicht notwendigen Umgang zurückzuführen ist.</p>
          </Section>
          <Section title="Ausschluss bzw. vorzeitiges Erlöschen des Widerrufsrechts">
            <p>Das Widerrufsrecht besteht gemäß § 312g Abs. 2 Nr. 1 BGB nicht bei Verträgen zur Lieferung von Waren, die nicht vorgefertigt sind und für deren Herstellung eine individuelle Auswahl oder Bestimmung durch den Verbraucher maßgeblich ist oder die eindeutig auf die persönlichen Bedürfnisse des Verbrauchers zugeschnitten sind. Dies kann insbesondere bei tatsächlich individuell personalisierten Artikeln gelten. Bei gewöhnlichen Standardprodukten bleibt das gesetzliche Widerrufsrecht bestehen.</p>
          </Section>
          <Section title="Muster-Widerrufsformular">
            <p>An Fatih Akmese – TH SPORTWELT, Happinger Str. 77, 83026 Rosenheim, E-Mail: info@thsportwelt.de:</p>
            <p>Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über den Kauf der folgenden Waren (*) / die Erbringung der folgenden Dienstleistung (*):</p>
            <p>Bestellt am (*) / erhalten am (*):<br />Name des/der Verbraucher(s):<br />Anschrift des/der Verbraucher(s):<br />Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier):<br />Datum:</p>
            <p>(*) Unzutreffendes streichen.</p>
          </Section>
        </>}

        <div className="border-t border-slate-200 pt-6 mt-10 text-xs text-slate-500">
          <p>TH SPORTWELT · Fatih Akmese · Rosenheim</p>
          <a href="/" className="inline-block mt-3 text-emerald-700 hover:underline">Zurück zum Shop</a>
        </div>
      </article>
    </main>
  );
};
