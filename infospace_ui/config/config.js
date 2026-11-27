module.exports = {
    development: {
        host: "localhost",
        port: "1337",
        digitizationApi: {
            baseUrl: "https://staging-dcms.keralacourts.in/",
            username: "digitizationIM",
            password: "f2qX36k6ME3D",
            tokenTtlMs: 150000,
            encryptionKey: "U2FsdGVkX1+Fz3Z5Y2V0b3JQZXRlcjE=",
            district: "Ernakulam",
            documentRoot: "/",
            establishments: [
    { courtCode: "KLER57", courtName: "Additional Special Sessions Court /SPE/CBI -III,Ernakulam" },
    { courtCode: "KLER75", courtName: "Addl. Chief Judicial Magistrate (Special Court for Cases Related to MPs/MLAs), Ernakulam" },
    { courtCode: "KLER23", courtName: "Addl. Chief Judicial Magistrate Court (Economic Offense), Ernakulam" },
    { courtCode: "KLER06", courtName: "Addl.Chief Judicial Magistrate Court Ernakulam" },
    { courtCode: "KLER56", courtName: "Addl.District Court for cases against Atrocities and Sexual violence against women and children, Ernakulam" },
    { courtCode: "KLER05", courtName: "Chief Judicial Magistrate Court Ernakulam" },
    { courtCode: "KLER78", courtName: "Commercial Court, Ernakulam" },
    { courtCode: "KLER01", courtName: "District and Sessions Court/Rent Control Appellate Authority Ernakulam" },
    { courtCode: "KLER14", courtName: "Family Court, Ernakulam" },
    { courtCode: "KLER71", courtName: "Judicial First class Magistrate Court (NI Act) Ernakulam" },
    { courtCode: "KLER68", courtName: "Judicial First class Magistrate Court IX Ernakulam" },
    { courtCode: "KLER66", courtName: "Judicial First class Magistrate Court VIII Ernakulam" },
    { courtCode: "KLAL15", courtName: "Addl MACT, Mavelikkara" },

  ]
        }
    }

};
//https://filing.keralacourts.in/    Q2hhdEdQVF9BRVNfMjU2X1NlY3VyZV9LZXlfMTIzNA==
//https://staging-dcms.keralacourts.in/ U2FsdGVkX1+Fz3Z5Y2V0b3JQZXRlcjE= 