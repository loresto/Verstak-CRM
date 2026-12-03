import fs from "node:fs";
import path from "node:path";
import PdfPrinter from "pdfmake/src/printer";
import { fmtDate } from "@/lib/date";
import { fmtPhone } from "@/lib/utils";
import { rublesInWords } from "@/lib/moneywords";
import { sbpPayment, sbpQrDataUrl } from "@/lib/pay";
export type DocPayload = {
  org: {
    name: string;
    full_name?: string;
    phone: string;
    email?: string;
    site?: string;
    address: string;
    legal_address?: string;
    city?: string;
    inn: string;
    kpp?: string;
    ogrn?: string;
    okpo?: string;
    bank?: string;
    bik?: string;
    account?: string;
    corr_account?: string;
    director?: string;
    director_position?: string;
    tax_note?: string;
  };
  order: {
    number: string;
    created_at: string;
    closed_at: string | null;
    complaint: string | null;
    master: string | null;
    mileage: number | null;
  };
  client: {
    name: string | null;
    phone: string | null;
    kind?: string;
    inn?: string | null;
    kpp?: string | null;
    ogrn?: string | null;
    legal_address?: string | null;
    contact?: string | null;
  };
  vehicle: { plate: string | null; make: string | null; model: string | null; vin: string | null };
  /** approval — решение клиента по работе (для дефектной ведомости). */
  items: { kind: string; name: string; qty: number; price: number; approval?: string }[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
};

type PdfNode = Record<string, unknown>;

/** Виды документов, которые умеет собирать CRM. */
export type DocKind = "act" | "invoice" | "contract" | "upd" | "warranty" | "defect";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
function fontFiles() {
    const normal = path.join(FONT_DIR, "Tinos-Regular.ttf");
    const bold = path.join(FONT_DIR, "Tinos-Bold.ttf");
    if (!fs.existsSync(normal) || !fs.existsSync(bold)) {
        throw new Error("Не найдены шрифты документов (assets/fonts)");
    }
    return {
        normal,
        bold,
        italics: normal,
        bolditalics: bold
    };
}
const RUB2 = new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});
/** Сумма в формате документа: 4 850,00 (без знака валюты). */ function rub(value: number | null | undefined) {
    return RUB2.format(Number(value) || 0);
}
function qtyText(value: number) {
    return Number.isInteger(value) ? String(value) : RUB2.format(value);
}
const PLACEHOLDER = "______________________";
/** Вид документа и заголовок по ГОСТ Р 7.0.97-2016. */ function docHeading(kind: DocKind) {
    if (kind === "act") {
        return {
            title: "АКТ ВЫПОЛНЕННЫХ РАБОТ (ОКАЗАННЫХ УСЛУГ)",
            subject: "о выполнении работ (оказании услуг) по заказ-наряду"
        };
    }
    if (kind === "invoice") {
        return {
            title: "СЧЁТ НА ОПЛАТУ",
            subject: "на оплату работ (услуг) и материалов"
        };
    }
    if (kind === "upd") {
        return {
            title: "УНИВЕРСАЛЬНЫЙ ПЕРЕДАТОЧНЫЙ ДОКУМЕНТ",
            subject: "Статус документа: 1 — счёт-фактура и передаточный документ (акт)"
        };
    }
    if (kind === "warranty") {
        return {
            title: "ГАРАНТИЙНЫЙ ТАЛОН",
            subject: "к заказ-наряду на выполнение работ (оказание услуг)"
        };
    }
    if (kind === "defect") {
        return {
            title: "ДЕФЕКТНАЯ ВЕДОМОСТЬ",
            subject: "к заказ-наряду — перечень неисправностей и согласование работ"
        };
    }
    return {
        title: "ДОГОВОР-ЗАКАЗ",
        subject: "на выполнение работ (оказание услуг)"
    };
}
export function buildDocument(
    kind: DocKind,
    number: string,
    p: DocPayload,
    docDate?: string,
    payQr?: {
        dataUrl: string;
        caption: string;
    } | null
): Record<string, unknown> {
    const date = docDate || p.order.created_at;
    const orgTitle = (p.org.full_name || p.org.name).toUpperCase();
    const city = p.org.city?.trim() || "";
    const address = p.org.legal_address || p.org.address || "";
    const contactLine = [
        p.org.phone ? `тел.: ${fmtPhone(p.org.phone)}` : "",
        p.org.email || "",
        p.org.site || ""
    ].filter(Boolean).join(", ");
    const requisites = [
        p.org.inn ? `ИНН ${p.org.inn}` : "",
        p.org.kpp ? `КПП ${p.org.kpp}` : "",
        p.org.ogrn ? `ОГРН ${p.org.ogrn}` : "",
        p.org.okpo ? `ОКПО ${p.org.okpo}` : ""
    ].filter(Boolean).join(", ");
    const signedBy = p.org.director || p.order.master || "";
    const position = p.org.director_position || "Руководитель";
    const isCompany = p.client.kind === "company";
    const car = [
        p.vehicle.make,
        p.vehicle.model
    ].filter(Boolean).join(" ") || "автомобиль";
    const carLine = [
        car,
        p.vehicle.plate ? `гос. рег. знак ${p.vehicle.plate}` : "",
        p.vehicle.vin ? `VIN ${p.vehicle.vin}` : "",
        p.order.mileage ? `пробег ${p.order.mileage.toLocaleString("ru-RU")} км` : ""
    ].filter(Boolean).join(", ");
    const heading = docHeading(kind);
    const clientText = (()=>{
        if (!p.client.name) return "—";
        const parts = [
            p.client.name
        ];
        if (isCompany) {
            if (p.client.legal_address) parts.push(p.client.legal_address);
            const req = [
                p.client.inn ? `ИНН ${p.client.inn}` : "",
                p.client.kpp ? `КПП ${p.client.kpp}` : "",
                p.client.ogrn ? `ОГРН ${p.client.ogrn}` : ""
            ].filter(Boolean).join(", ");
            if (req) parts.push(req);
            if (p.client.contact) parts.push(`контактное лицо: ${p.client.contact}`);
        }
        if (p.client.phone) parts.push(`тел.: ${fmtPhone(p.client.phone)}`);
        return parts.join(", ");
    })();
    const contact = [
        {
            text: `${orgTitle}`,
            bold: true,
            fontSize: 14,
            alignment: "center"
        },
        ...address ? [
            {
                text: address,
                fontSize: 10,
                alignment: "center",
                margin: [
                    0,
                    2,
                    0,
                    0
                ]
            }
        ] : [],
        ...requisites ? [
            {
                text: requisites,
                fontSize: 10,
                alignment: "center",
                margin: [
                    0,
                    2,
                    0,
                    0
                ]
            }
        ] : [],
        ...contactLine ? [
            {
                text: contactLine,
                fontSize: 10,
                alignment: "center",
                margin: [
                    0,
                    2,
                    0,
                    0
                ]
            }
        ] : []
    ];
    const header: PdfNode[] = kind === "upd" ? [] : [
        ...contact,
        {
            canvas: [
                {
                    type: "line",
                    x1: 0,
                    y1: 0,
                    x2: 507,
                    y2: 0,
                    lineWidth: 1,
                    lineColor: "#000000"
                }
            ],
            margin: [
                0,
                10,
                0,
                0
            ]
        },
        {
            text: heading.title,
            bold: true,
            fontSize: 14,
            alignment: "center",
            margin: [
                0,
                8,
                0,
                2
            ]
        },
        {
            text: `№ ${number} от ${fmtDate(date)}`,
            fontSize: 12,
            alignment: "center"
        },
        {
            columns: [
                {
                    text: city ? `г. ${city}` : "",
                    fontSize: 11
                },
                {
                    text: "",
                    width: "*"
                },
                {
                    text: heading.subject,
                    fontSize: 10,
                    alignment: "right",
                    italics: true
                }
            ],
            margin: [
                0,
                8,
                0,
                0
            ]
        }
    ];
    const parties = {
        margin: [
            0,
            8,
            0,
            6
        ],
        table: {
            widths: [
                92,
                "*"
            ],
            body: [
                [
                    {
                        text: "Исполнитель:",
                        bold: true,
                        fontSize: 10.5
                    },
                    {
                        text: `${orgTitle}${address ? `, ${address}` : ""}${requisites ? `, ${requisites}` : ""}${contactLine ? `, ${contactLine}` : ""}`,
                        fontSize: 10.5
                    }
                ],
                [
                    {
                        text: "Заказчик:",
                        bold: true,
                        fontSize: 10.5
                    },
                    {
                        text: clientText,
                        fontSize: 10.5
                    }
                ],
                [
                    {
                        text: "Основание:",
                        bold: true,
                        fontSize: 10.5
                    },
                    {
                        text: `заказ-наряд № ${p.order.number} от ${fmtDate(p.order.created_at)}`,
                        fontSize: 10.5
                    }
                ],
                [
                    {
                        text: "Автомобиль:",
                        bold: true,
                        fontSize: 10.5
                    },
                    {
                        text: carLine,
                        fontSize: 10.5
                    }
                ]
            ]
        },
        layout: "noBorders"
    };
    const itemsBody = [
        [
            {
                text: "№\nп/п",
                bold: true,
                alignment: "center",
                fontSize: 9.5
            },
            {
                text: "Наименование работ (услуг), материалов",
                bold: true,
                fontSize: 9.5
            },
            {
                text: "Ед.\nизм.",
                bold: true,
                alignment: "center",
                fontSize: 9.5
            },
            {
                text: "Кол-\nво",
                bold: true,
                alignment: "center",
                fontSize: 9.5
            },
            {
                text: "Цена,\nруб.",
                bold: true,
                alignment: "right",
                fontSize: 9.5
            },
            {
                text: "Стоимость,\nруб.",
                bold: true,
                alignment: "right",
                fontSize: 9.5
            }
        ],
        ...p.items.map((i, idx)=>[
                {
                    text: String(idx + 1),
                    alignment: "center",
                    fontSize: 10
                },
                {
                    text: i.name,
                    fontSize: 10
                },
                {
                    text: i.kind === "part" ? "шт." : "усл.",
                    alignment: "center",
                    fontSize: 10
                },
                {
                    text: qtyText(i.qty),
                    alignment: "center",
                    fontSize: 10
                },
                {
                    text: rub(i.price),
                    alignment: "right",
                    fontSize: 10
                },
                {
                    text: rub(i.qty * i.price),
                    alignment: "right",
                    fontSize: 10
                }
            ]),
        [
            {
                text: "Итого:",
                colSpan: 4,
                alignment: "right",
                bold: true,
                fontSize: 10
            },
            {},
            {},
            {},
            {
                text: "",
                fontSize: 10
            },
            {
                text: rub(p.subtotal),
                alignment: "right",
                bold: true,
                fontSize: 10
            }
        ],
        ...p.discount > 0 ? [
            [
                {
                    text: "Скидка:",
                    colSpan: 4,
                    alignment: "right",
                    fontSize: 10
                },
                {},
                {},
                {},
                {
                    text: "",
                    fontSize: 10
                },
                {
                    text: `−${rub(p.discount)}`,
                    alignment: "right",
                    fontSize: 10
                }
            ]
        ] : [],
        [
            {
                text: "Всего к оплате:",
                colSpan: 4,
                alignment: "right",
                bold: true,
                fontSize: 10.5
            },
            {},
            {},
            {},
            {
                text: "",
                fontSize: 10
            },
            {
                text: rub(p.total),
                alignment: "right",
                bold: true,
                fontSize: 10.5
            }
        ]
    ];
    const itemsTable = {
        table: {
            headerRows: 1,
            widths: [
                28,
                "*",
                34,
                36,
                70,
                76
            ],
            body: itemsBody
        },
        layout: {
            hLineWidth: (i: number, node: { table: { body: unknown[] } })=>i === 0 || i === 1 ? 0.9 : i === node.table.body.length ? 1 : 0.5,
            vLineWidth: ()=>0.5,
            hLineColor: ()=>"#000000",
            vLineColor: ()=>"#000000",
            paddingTop: ()=>2.5,
            paddingBottom: ()=>2.5,
            paddingLeft: ()=>3.5,
            paddingRight: ()=>3.5
        },
        margin: [
            0,
            0,
            0,
            0
        ]
    };
    const totals = [
        {
            text: `Всего оказано работ (услуг) на сумму ${rub(p.total)} руб.`,
            bold: true,
            fontSize: 11,
            margin: [
                0,
                10,
                0,
                0
            ]
        },
        {
            text: `Сумма прописью: ${rublesInWords(p.total)}.`,
            fontSize: 11,
            margin: [
                0,
                3,
                0,
                0
            ]
        },
        ...p.org.tax_note ? [
            {
                text: `НДС: ${p.org.tax_note}.`,
                fontSize: 10.5,
                margin: [
                    0,
                    3,
                    0,
                    0
                ]
            }
        ] : []
    ];
    const fixedPriceNote = "Стоимость работ определена фиксированным прайсом Исполнителя: фиксированная цена за каждую работу, без расчёта по нормо-часам.";
    const signatures = (leftTitle: string, leftName: string, secondLine?: string)=>({
            margin: [
                0,
                6,
                0,
                0
            ],
            table: {
                widths: [
                    "*",
                    "*"
                ],
                body: [
                    [
                        {
                            text: "Исполнитель",
                            bold: true,
                            fontSize: 10.5
                        },
                        {
                            text: "Заказчик",
                            bold: true,
                            fontSize: 10.5
                        }
                    ],
                    [
                        {
                            text: leftTitle,
                            fontSize: 10,
                            margin: [
                                0,
                                6,
                                0,
                                0
                            ]
                        },
                        {
                            text: p.client.name || "—",
                            fontSize: 10,
                            margin: [
                                0,
                                6,
                                0,
                                0
                            ]
                        }
                    ],
                    [
                        {
                            stack: [
                                {
                                    text: `${PLACEHOLDER} / ${leftName || PLACEHOLDER}`,
                                    fontSize: 10,
                                    margin: [
                                        0,
                                        14,
                                        0,
                                        0
                                    ]
                                },
                                {
                                    text: "        (подпись)                    (расшифровка подписи)",
                                    fontSize: 7.5,
                                    color: "#333333"
                                },
                                ...secondLine ? [
                                    {
                                        text: secondLine,
                                        fontSize: 10,
                                        margin: [
                                            0,
                                            14,
                                            0,
                                            0
                                        ]
                                    }
                                ] : [],
                                ...isCompany ? [
                                    {
                                        text: "М.П.",
                                        fontSize: 10,
                                        margin: [
                                            0,
                                            10,
                                            0,
                                            0
                                        ]
                                    }
                                ] : []
                            ]
                        },
                        {
                            stack: [
                                {
                                    text: `${PLACEHOLDER} / ${p.client.name || PLACEHOLDER}`,
                                    fontSize: 10,
                                    margin: [
                                        0,
                                        14,
                                        0,
                                        0
                                    ]
                                },
                                {
                                    text: "        (подпись)                    (расшифровка подписи)",
                                    fontSize: 7.5,
                                    color: "#333333"
                                },
                                ...isCompany ? [
                                    {
                                        text: "М.П.",
                                        fontSize: 10,
                                        margin: [
                                            0,
                                            10,
                                            0,
                                            0
                                        ]
                                    }
                                ] : []
                            ]
                        }
                    ]
                ]
            },
            layout: "noBorders"
        });
    const intro = [];
    const body = [];
    if (kind === "act") {
        intro.push({
            text: `Настоящий акт составлен в том, что Исполнитель оказал Заказчику работы (услуги) по ремонту и техническому обслуживанию автомобиля ${carLine}, а Заказчик принял результат работ.`,
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                4,
                0,
                0
            ]
        }, parties, {
            text: "Перечень и стоимость выполненных работ (оказанных услуг):",
            fontSize: 11,
            margin: [
                0,
                10,
                0,
                4
            ]
        });
        body.push(itemsTable, ...totals, {
            text: "Работы (услуги) выполнены полностью и в срок. Заказчик претензий по объёму, качеству и срокам оказания услуг не имеет.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [
                0,
                10,
                0,
                0
            ]
        }, {
            text: fixedPriceNote,
            fontSize: 10.5,
            alignment: "justify",
            margin: [
                0,
                3,
                0,
                0
            ]
        }, {
            text: "Настоящий акт составлен в двух экземплярах, имеющих одинаковую юридическую силу, по одному для каждой из сторон.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [
                0,
                3,
                0,
                0
            ]
        }, signatures(position, signedBy));
    }
    if (kind === "warranty") {
        intro.push({
            text: `Гарантийный талон выдан Исполнителем Заказчику на автомобиль ${carLine} по заказ-наряду № ${p.order.number} от ${fmtDate(p.order.created_at)}.` +
                (p.order.mileage ? ` Пробег при выдаче: ${p.order.mileage} км.` : ""),
            fontSize: 11,
            alignment: "justify",
            margin: [0, 4, 0, 0]
        }, parties, {
            text: "Перечень работ и материалов, на которые распространяется гарантия:",
            fontSize: 11,
            margin: [0, 10, 0, 4]
        });
        body.push(itemsTable, ...totals, {
            text: "Гарантийный срок: 12 месяцев или 20 000 км пробега — в зависимости от того, что наступит раньше, если иной срок не указан в заказ-наряде.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [0, 10, 0, 0]
        }, {
            text: "Гарантия распространяется на выполненные работы и на детали, установленные Исполнителем. Гарантия не действует, если: автомобиль эксплуатировался с нарушением правил или перегревался; повреждения возникли в результате ДТП, удара, попадания воды или иных внешних воздействий; вмешательство в узлы выполняли третьи лица; не проводилось рекомендованное обслуживание; неисправность вызвана естественным износом деталей, не заменённых при ремонте.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [0, 3, 0, 0]
        }, {
            text: "Заказчик ознакомлен с условиями гарантии, получил рекомендации по эксплуатации и обязуется обращаться по гарантийным случаям до истечения срока гарантии.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [0, 3, 0, 0]
        }, {
            text: "Талон действителен при предъявлении вместе с заказ-нарядом и документом, подтверждающим оплату.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [0, 3, 0, 0]
        }, signatures(position, signedBy));
    }
    if (kind === "defect") {
        const sumOf = (rows: { qty: number; price: number }[]) => rows.reduce((acc, i) => acc + i.qty * i.price, 0);
        const approved = p.items.filter((i) => i.approval === "approved");
        const declined = p.items.filter((i) => i.approval === "declined");
        const undecided = p.items.length - approved.length - declined.length;
        const mark = "V";
        const defectBody = [
            [
                { text: "№\nп/п", bold: true, alignment: "center", fontSize: 9.5 },
                { text: "Выявленная неисправность, работа (услуга)", bold: true, fontSize: 9.5 },
                { text: "Кол-\nво", bold: true, alignment: "center", fontSize: 9.5 },
                { text: "Цена,\nруб.", bold: true, alignment: "right", fontSize: 9.5 },
                { text: "Стоимость,\nруб.", bold: true, alignment: "right", fontSize: 9.5 },
                { text: "Согла-\nсовано", bold: true, alignment: "center", fontSize: 9.5 },
                { text: "Отказ", bold: true, alignment: "center", fontSize: 9.5 }
            ],
            ...p.items.map((i, idx) => [
                { text: String(idx + 1), alignment: "center", fontSize: 9.5 },
                { text: i.name, fontSize: 9.5 },
                { text: qtyText(i.qty), alignment: "center", fontSize: 9.5 },
                { text: rub(i.price), alignment: "right", fontSize: 9.5 },
                { text: rub(i.qty * i.price), alignment: "right", fontSize: 9.5 },
                { text: i.approval === "approved" ? mark : "", alignment: "center", fontSize: 10, bold: true },
                { text: i.approval === "declined" ? mark : "", alignment: "center", fontSize: 10, bold: true }
            ]),
            [
                { text: "Итого:", colSpan: 4, alignment: "right", bold: true, fontSize: 10 },
                {},
                {},
                {},
                { text: rub(sumOf(p.items)), alignment: "right", bold: true, fontSize: 10 },
                { text: "", fontSize: 10 },
                { text: "", fontSize: 10 }
            ]
        ];
        intro.push({
            text: `При осмотре автомобиля ${carLine} по заказ-наряду № ${p.order.number} от ${fmtDate(p.order.created_at)} выявлены перечисленные ниже неисправности и определены работы, необходимые для их устранения.` +
                (p.order.complaint ? ` Причина обращения: ${p.order.complaint}.` : ""),
            fontSize: 11,
            alignment: "justify",
            margin: [0, 4, 0, 0]
        }, parties, {
            text: "Перечень выявленных неисправностей и работ:",
            fontSize: 11,
            margin: [0, 10, 0, 4]
        });
        body.push({
            table: {
                headerRows: 1,
                widths: [24, "*", 30, 56, 62, 58, 44],
                body: defectBody
            },
            layout: {
                hLineWidth: (i: number, node: { table: { body: unknown[] } }) => i === 0 || i === 1 ? 0.9 : i === node.table.body.length ? 1 : 0.5,
                vLineWidth: () => 0.5,
                hLineColor: () => "#000000",
                vLineColor: () => "#000000",
                paddingTop: () => 3.5,
                paddingBottom: () => 3.5,
                paddingLeft: () => 4,
                paddingRight: () => 4
            }
        }, {
            text: `Согласовано работ на сумму ${rub(sumOf(approved))} руб., от работ на сумму ${rub(sumOf(declined))} руб. заказчик отказался.` +
                (undecided > 0 ? ` Без решения заказчика осталось позиций: ${undecided}.` : ""),
            fontSize: 10.5,
            alignment: "justify",
            margin: [0, 8, 0, 0]
        }, {
            text: "Отметка «V» в графе «Согласовано» означает согласие заказчика на выполнение работы по указанной стоимости и на использование материалов, необходимых для её выполнения. Отметка «V» в графе «Отказ» означает отказ от работы: такая работа исполнителем не выполняется, оплате не подлежит, ответственность за возможные последствия отказа исполнитель не несёт.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [0, 4, 0, 0]
        }, {
            text: "Заказчик подтверждает, что перечень неисправностей, объём и стоимость работ ему разъяснены и понятны. Ведомость составлена в двух экземплярах, по одному для каждой из сторон, и является приложением к заказ-наряду.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [0, 4, 0, 0]
        }, signatures(position, signedBy));
    }
    if (kind === "invoice") {
        const bankRows = [
            {
                text: `Получатель: ${orgTitle}${requisites ? `, ${requisites}` : ""}`,
                fontSize: 10.5
            },
            {
                text: `Банк получателя: ${p.org.bank || PLACEHOLDER}${p.org.bik ? `, БИК ${p.org.bik}` : ""}`,
                fontSize: 10.5,
                margin: [
                    0,
                    2,
                    0,
                    0
                ]
            },
            {
                text: `Расчётный счёт: ${p.org.account || PLACEHOLDER}${p.org.corr_account ? `, корреспондентский счёт: ${p.org.corr_account}` : ""}`,
                fontSize: 10.5,
                margin: [
                    0,
                    2,
                    0,
                    0
                ]
            },
            {
                text: `Плательщик: ${clientText}`,
                fontSize: 10.5,
                margin: [
                    0,
                    6,
                    0,
                    0
                ]
            },
            {
                text: `Назначение платежа: оплата по счёту № ${number} от ${fmtDate(date)} за работы (услуги) по заказ-наряду № ${p.order.number}.`,
                fontSize: 10.5,
                margin: [
                    0,
                    2,
                    0,
                    0
                ]
            }
        ];
        intro.push({
            margin: [
                0,
                10,
                0,
                10
            ],
            table: {
                widths: [
                    "*"
                ],
                body: bankRows.map((r)=>[
                        r
                    ])
            },
            layout: {
                hLineWidth: ()=>0.5,
                vLineWidth: ()=>0.5,
                hLineColor: ()=>"#000000",
                vLineColor: ()=>"#000000",
                paddingTop: ()=>4,
                paddingBottom: ()=>4,
                paddingLeft: ()=>6,
                paddingRight: ()=>6
            }
        }, {
            text: "Перечень работ (услуг) и материалов:",
            fontSize: 11,
            margin: [
                0,
                4,
                0,
                4
            ]
        });
        body.push(itemsTable, ...totals, {
            text: "Счёт действителен к оплате в течение трёх банковских дней. Оплата счёта означает согласие с объёмом и стоимостью работ.",
            fontSize: 10.5,
            alignment: "justify",
            margin: [
                0,
                10,
                0,
                0
            ]
        }, {
            text: fixedPriceNote,
            fontSize: 10.5,
            alignment: "justify",
            margin: [
                0,
                3,
                0,
                0
            ]
        }, {
            margin: [
                0,
                26,
                0,
                0
            ],
            table: {
                widths: [
                    "*",
                    "*"
                ],
                body: [
                    [
                        {
                            stack: [
                                {
                                    text: position,
                                    fontSize: 10
                                },
                                {
                                    text: `${PLACEHOLDER} / ${signedBy || PLACEHOLDER}`,
                                    fontSize: 10,
                                    margin: [
                                        0,
                                        16,
                                        0,
                                        0
                                    ]
                                },
                                {
                                    text: "        (подпись)                    (расшифровка подписи)",
                                    fontSize: 7.5,
                                    color: "#333333"
                                },
                                {
                                    text: "М.П.",
                                    fontSize: 10,
                                    margin: [
                                        0,
                                        12,
                                        0,
                                        0
                                    ]
                                }
                            ]
                        },
                        {
                            stack: [
                                {
                                    text: "Главный бухгалтер",
                                    fontSize: 10
                                },
                                {
                                    text: `${PLACEHOLDER} / ${PLACEHOLDER}`,
                                    fontSize: 10,
                                    margin: [
                                        0,
                                        16,
                                        0,
                                        0
                                    ]
                                },
                                {
                                    text: "        (подпись)                    (расшифровка подписи)",
                                    fontSize: 7.5,
                                    color: "#333333"
                                }
                            ]
                        }
                    ]
                ]
            },
            layout: "noBorders"
        });
    }
    if (kind === "contract") {
        const endDate = p.order.closed_at ? fmtDate(p.order.closed_at) : "по завершении работ";
        const orgParty = `${orgTitle}${address ? `, ${address}` : ""}${requisites ? `, ${requisites}` : ""}${contactLine ? `, ${contactLine}` : ""}`;
        intro.push({
            margin: [
                0,
                10,
                0,
                8
            ],
            table: {
                widths: [
                    "*",
                    "*"
                ],
                body: [
                    [
                        {
                            stack: [
                                {
                                    text: "ИСПОЛНИТЕЛЬ",
                                    bold: true,
                                    fontSize: 9.5
                                },
                                {
                                    text: orgTitle,
                                    bold: true,
                                    fontSize: 10.5,
                                    margin: [
                                        0,
                                        2,
                                        0,
                                        0
                                    ]
                                },
                                ...address ? [
                                    {
                                        text: address,
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : [],
                                ...requisites ? [
                                    {
                                        text: requisites,
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : [],
                                ...p.org.bank ? [
                                    {
                                        text: `Банк: ${p.org.bank}${p.org.bik ? `, БИК ${p.org.bik}` : ""}`,
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : [],
                                ...p.org.account ? [
                                    {
                                        text: `Р/с: ${p.org.account}${p.org.corr_account ? `, к/с: ${p.org.corr_account}` : ""}`,
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : [],
                                ...contactLine ? [
                                    {
                                        text: contactLine,
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : []
                            ]
                        },
                        {
                            stack: [
                                {
                                    text: "ЗАКАЗЧИК",
                                    bold: true,
                                    fontSize: 9.5
                                },
                                {
                                    text: p.client.name || "—",
                                    bold: true,
                                    fontSize: 10.5,
                                    margin: [
                                        0,
                                        2,
                                        0,
                                        0
                                    ]
                                },
                                ...isCompany && p.client.legal_address ? [
                                    {
                                        text: p.client.legal_address,
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : [],
                                ...isCompany ? [
                                    {
                                        text: [
                                            p.client.inn ? `ИНН ${p.client.inn}` : "",
                                            p.client.kpp ? `КПП ${p.client.kpp}` : "",
                                            p.client.ogrn ? `ОГРН ${p.client.ogrn}` : ""
                                        ].filter(Boolean).join(", "),
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : [],
                                ...p.client.phone ? [
                                    {
                                        text: `тел.: ${fmtPhone(p.client.phone)}`,
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : [],
                                ...isCompany && p.client.contact ? [
                                    {
                                        text: `контактное лицо: ${p.client.contact}`,
                                        fontSize: 9.5,
                                        margin: [
                                            0,
                                            1,
                                            0,
                                            0
                                        ]
                                    }
                                ] : []
                            ]
                        }
                    ]
                ]
            },
            layout: "noBorders"
        }, {
            text: `Исполнитель (${orgParty}) и Заказчик (${clientText}), именуемые в дальнейшем «Стороны», заключили настоящий договор-заказ о нижеследующем.`,
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                6,
                0,
                0
            ]
        }, {
            text: "1. Предмет договора",
            bold: true,
            fontSize: 11,
            margin: [
                0,
                10,
                0,
                0
            ]
        }, {
            text: `1.1. Исполнитель обязуется выполнить работы (оказать услуги) по ремонту и техническому обслуживанию автомобиля ${carLine}, а Заказчик — принять и оплатить результат работ.`,
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                2,
                0,
                0
            ]
        }, {
            text: "1.2. Перечень работ (услуг) и материалов приведён в таблице. Цены являются фиксированными: за каждую работу установлена единая цена по прайсу Исполнителя.",
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                2,
                0,
                0
            ]
        }, {
            text: "2. Стоимость работ и порядок расчётов",
            bold: true,
            fontSize: 11,
            margin: [
                0,
                10,
                0,
                0
            ]
        }, {
            text: `2.1. Общая стоимость работ (услуг) и материалов составляет ${rub(p.total)} руб.${p.discount > 0 ? ` (с учётом скидки ${rub(p.discount)} руб.)` : ""}.`,
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                2,
                0,
                0
            ]
        }, {
            text: "2.2. Заказчик оплачивает работы в день выдачи автомобиля наличными, банковской картой или безналичным переводом.",
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                2,
                0,
                0
            ]
        }, {
            text: "3. Сроки и приёмка",
            bold: true,
            fontSize: 11,
            margin: [
                0,
                10,
                0,
                0
            ]
        }, {
            text: `3.1. Начало работ — ${fmtDate(p.order.created_at)}. Окончание работ — ${endDate}.`,
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                2,
                0,
                0
            ]
        }, {
            text: "3.2. Приёмка результата работ оформляется актом выполненных работ, который подписывается Сторонами.",
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                2,
                0,
                0
            ]
        }, {
            text: "4. Перечень работ (услуг) и материалов",
            bold: true,
            fontSize: 11,
            margin: [
                0,
                12,
                0,
                4
            ]
        }, itemsTable, ...totals, {
            text: "5. Заключительные положения",
            bold: true,
            fontSize: 11,
            margin: [
                0,
                10,
                0,
                0
            ]
        }, {
            text: "5.1. Договор вступает в силу с момента подписания Сторонами и действует до полного исполнения обязательств. Договор составлен в двух экземплярах, имеющих одинаковую юридическую силу.",
            fontSize: 11,
            alignment: "justify",
            margin: [
                0,
                2,
                0,
                0
            ]
        }, signatures(position, signedBy));
    }
    if (kind === "upd") {
      const okpo = p.org.okpo?.trim() || "—";
      const seller = `${orgTitle}${address ? `, ${address}` : ""}${contactLine ? `, ${contactLine}` : ""}`;
      const buyer = p.client.name || "—";
      const basis = `заказ-наряд № ${p.order.number} от ${fmtDate(p.order.created_at)}`;
      const operation = "реализация работ (услуг)";

      // Шапка как в ТОРГ-12: отправитель, получатель, поставщик, плательщик, основание.
      const updTop: Record<string, unknown>[][] = [
        [
          { text: "Организация-отправитель (продавец)", fontSize: 8.5 },
          { text: seller, fontSize: 8.5 },
          { text: "по ОКПО", fontSize: 7.5, alignment: "right" },
          { text: okpo, fontSize: 8.5, alignment: "center" },
        ],
        [
          { text: "Грузополучатель (покупатель)", fontSize: 8.5 },
          { text: clientText, fontSize: 8.5 },
          { text: "по ОКПО", fontSize: 7.5, alignment: "right" },
          { text: "—", fontSize: 8.5, alignment: "center" },
        ],
        [
          { text: "Поставщик", fontSize: 8.5 },
          { text: seller, fontSize: 8.5 },
          { text: "по ОКПО", fontSize: 7.5, alignment: "right" },
          { text: okpo, fontSize: 8.5, alignment: "center" },
        ],
        [
          { text: "Плательщик", fontSize: 8.5 },
          { text: buyer, fontSize: 8.5 },
          { text: "по ОКПО", fontSize: 7.5, alignment: "right" },
          { text: "—", fontSize: 8.5, alignment: "center" },
        ],
        [
          { text: "Основание", fontSize: 8.5 },
          { text: basis, colSpan: 3, fontSize: 8.5 },
          {},
          {},
        ],
        [
          { text: "Транспортное средство", fontSize: 8.5 },
          { text: carLine, colSpan: 3, fontSize: 8.5 },
          {},
          {},
        ],
        [
          { text: "Вид операции", fontSize: 8.5 },
          { text: operation, colSpan: 3, fontSize: 8.5 },
          {},
          {},
        ],
      ];

      const updTopTable: PdfNode = {
        table: { widths: [176, "*", 52, 74], body: updTop },
        layout: {
          hLineWidth: () => 0,
          vLineWidth: () => 0,
          paddingTop: () => 0.8,
          paddingBottom: () => 0.8,
          paddingLeft: () => 0,
          paddingRight: () => 6,
        },
      };

      const updTitle: PdfNode = {
        margin: [0, 6, 0, 4],
        columns: [
          { text: heading.title, bold: true, fontSize: 11, width: "*" },
          {
            width: 200,
            table: {
              widths: ["*", 72],
              body: [
                [
                  { text: "Номер документа", fontSize: 7, alignment: "center" },
                  { text: "Дата составления", fontSize: 7, alignment: "center" },
                ],
                [
                  { text: number, fontSize: 9.5, alignment: "center", bold: true },
                  { text: fmtDate(date), fontSize: 9.5, alignment: "center" },
                ],
              ],
            },
            layout: {
              hLineWidth: () => 0.6,
              vLineWidth: () => 0.6,
              hLineColor: () => "#000000",
              vLineColor: () => "#000000",
              paddingTop: () => 1.5,
              paddingBottom: () => 1.5,
              paddingLeft: () => 2,
              paddingRight: () => 2,
            },
          },
        ],
      };

      const updNote = {
        text: "Статус документа: 1 — счёт-фактура и передаточный документ (акт). Табличная часть — по форме ТОРГ-12.",
        fontSize: 7.5,
        alignment: "justify",
        margin: [0, 0, 0, 4],
      };

      const headText = (text: string, size = 6.4) => ({
        text,
        bold: true,
        alignment: "center",
        fontSize: size,
        lineHeight: 1,
      });
      const cellText = (text: string, size = 7.2) => ({
        text,
        alignment: "center",
        fontSize: size,
        lineHeight: 1,
      });

      const updHead: Record<string, unknown>[][] = [
        [
          { ...headText("№\nп/п"), rowSpan: 2 },
          { ...headText("Товар"), colSpan: 2 },
          {},
          { ...headText("Единица измерения"), colSpan: 2 },
          {},
          { ...headText("Вид упаковки"), rowSpan: 2 },
          { ...headText("Количество"), colSpan: 2 },
          {},
          { ...headText("Масса брутто"), rowSpan: 2 },
          { ...headText("Масса нетто"), rowSpan: 2 },
          { ...headText("Цена,\nруб. коп."), rowSpan: 2 },
          { ...headText("Сумма без НДС,\nруб. коп."), rowSpan: 2 },
          { ...headText("НДС"), colSpan: 2 },
          {},
          { ...headText("Сумма с НДС,\nруб. коп."), rowSpan: 2 },
        ],
        [
          {},
          headText("наименование, характеристика, сорт, артикул товара"),
          headText("код"),
          headText("наименование"),
          headText("код по ОКЕИ"),
          {},
          headText("в одном месте"),
          headText("мест, штук"),
          {},
          {},
          {},
          {},
          headText("ставка, %"),
          headText("сумма, руб. коп."),
          {},
        ],
      ];

      const updRow = (i: DocPayload["items"][number], idx: number) => {
        const sum = i.qty * i.price;
        const isPart = i.kind === "part";
        return [
          cellText(String(idx + 1)),
          { text: i.name, fontSize: 7.2, lineHeight: 1.1 },
          cellText("—"),
          cellText(isPart ? "шт." : "усл."),
          cellText(isPart ? "796" : "876"),
          cellText("—"),
          { text: qtyText(i.qty), alignment: "center", fontSize: 7.2 },
          { text: qtyText(i.qty), alignment: "center", fontSize: 7.2 },
          cellText("—"),
          cellText("—"),
          { text: rub(i.price), alignment: "right", fontSize: 7.2 },
          { text: rub(sum), alignment: "right", fontSize: 7.2 },
          cellText("б/Н"),
          cellText("—"),
          { text: rub(sum), alignment: "right", fontSize: 7.2 },
        ];
      };

      const updTotalRow = (
        label: string,
        value: number,
        opts: { bold?: boolean; negative?: boolean } = {}
      ) => [
        {
          text: label,
          colSpan: 11,
          alignment: "right",
          bold: Boolean(opts.bold),
          fontSize: 8,
        },
        {},
        {},
        {},
        {},
        {},
        {},
        {},
        {},
        {},
        {},
        {
          text: opts.negative ? `−${rub(value)}` : rub(value),
          alignment: "right",
          bold: Boolean(opts.bold),
          fontSize: 8,
        },
        cellText("Х"),
        cellText("Х"),
        {
          text: opts.negative ? `−${rub(value)}` : rub(value),
          alignment: "right",
          bold: Boolean(opts.bold),
          fontSize: 8,
        },
      ];

      const updBody: Record<string, unknown>[][] = [
        ...updHead,
        ...p.items.map(updRow),
        updTotalRow("Итого", p.subtotal),
        ...(p.discount > 0 ? [updTotalRow("Скидка", p.discount, { negative: true })] : []),
        updTotalRow("Всего по накладной", p.total, { bold: true }),
      ];

      const signCaption = (text: string) => ({ text, fontSize: 6, color: "#333333" });

      const updSigned: PdfNode = {
        // Подписи не разрываем между листами — блок целиком уходит на следующий лист.
        unbreakable: true,
        margin: [0, 12, 0, 0],
        columns: [
          {
            width: "*",
            stack: [
              { text: "Отпуск работ (услуг) разрешил", bold: true, fontSize: 8.5 },
              { text: position, fontSize: 8 },
              { text: `${PLACEHOLDER} / ${signedBy || PLACEHOLDER}`, fontSize: 8.5, margin: [0, 6, 0, 0] },
              signCaption("(должность)                       (подпись)                       (расшифровка подписи)"),
              { text: "Главный (старший) бухгалтер", bold: true, fontSize: 8.5, margin: [0, 6, 0, 0] },
              { text: `${PLACEHOLDER} / ${PLACEHOLDER}`, fontSize: 8.5, margin: [0, 6, 0, 0] },
              signCaption("(должность)                       (подпись)                       (расшифровка подписи)"),
              { text: "Отпуск работ (услуг) произвёл", bold: true, fontSize: 8.5, margin: [0, 6, 0, 0] },
              { text: p.order.master ? `мастер ${p.order.master}` : "мастер", fontSize: 8 },
              { text: `${PLACEHOLDER} / ${p.order.master || PLACEHOLDER}`, fontSize: 8.5, margin: [0, 6, 0, 0] },
              signCaption("(должность)                       (подпись)                       (расшифровка подписи)"),
              { text: "М.П. «____» ____________ 20__ г.", fontSize: 8.5, margin: [0, 6, 0, 0] },
            ],
          },
          { width: 14, text: "" },
          {
            width: "*",
            stack: [
              { text: "Работы (услуги) принял", bold: true, fontSize: 8.5 },
              { text: p.client.name || PLACEHOLDER, fontSize: 8 },
              { text: `${PLACEHOLDER} / ${p.client.name || PLACEHOLDER}`, fontSize: 8.5, margin: [0, 6, 0, 0] },
              signCaption("(должность)                       (подпись)                       (расшифровка подписи)"),
              {
                text: "По доверенности № ______________ от «____» ______________ 20__ г.",
                fontSize: 8,
                margin: [0, 6, 0, 0],
              },
              { text: "М.П. «____» ____________ 20__ г.", fontSize: 8.5, margin: [0, 6, 0, 0] },
            ],
          },
        ],
      };

      intro.push(
        updTopTable,
        updTitle,
        updNote,
        {
          text: "Таблица позиций:",
          fontSize: 7.5,
          margin: [0, 2, 0, 3],
        }
      );
      body.push(
        {
          table: {
            headerRows: 2,
            widths: [20, "*", 30, 50, 34, 30, 36, 36, 34, 34, 62, 66, 30, 40, 66],
            body: updBody,
          },
          layout: {
            hLineWidth: (i: number) => (i === 0 || i === 2 ? 0.8 : 0.4),
            vLineWidth: () => 0.4,
            hLineColor: () => "#000000",
            vLineColor: () => "#000000",
            paddingTop: () => 1.6,
            paddingBottom: () => 1.6,
            paddingLeft: () => 1.5,
            paddingRight: () => 1.5,
          },
        },
        {
          text: `Всего наименований ${p.items.length}, на сумму ${rub(p.total)} руб.`,
          fontSize: 8.5,
          margin: [0, 6, 0, 0],
        },
        { text: `Сумма прописью: ${rublesInWords(p.total)}.`, fontSize: 8.5, margin: [0, 2, 0, 0] },
        {
          text: p.org.tax_note
            ? `НДС: ${p.org.tax_note}.`
            : "НДС не предъявляется (графа «НДС» — «б/Н»): организация применяет освобождение от НДС.",
          fontSize: 8,
          margin: [0, 2, 0, 0],
        },
        {
          text: `Основание: ${basis}. Работы (услуги) переданы, услуги оказаны в полном объёме, стороны претензий друг к другу не имеют.`,
          fontSize: 8.5,
          alignment: "justify",
          margin: [0, 4, 0, 0],
        },
        updSigned
      );
    }
    // УПД повторяет форму ТОРГ-12 — её печатают на листе А4 в альбомной ориентации.
    const landscape = kind === "upd";
    // Акт на 1–5 позиций должен помещаться на один лист: меньше верхний отступ и блок подписей.
    const pageMargins: [number, number, number, number] = landscape ? [22, 18, 16, 18] : [50, 34, 20, 50];
    return {
        pageSize: "A4",
        ...(landscape ? {
            pageOrientation: "landscape"
        } : {}),
        pageMargins,
        defaultStyle: {
            font: "Tinos",
            fontSize: 12,
            color: "#000000",
            lineHeight: 1.25
        },
        footer: (page: number, totalPages: number)=>({
                margin: [
                    pageMargins[0],
                    0,
                    pageMargins[2],
                    14
                ],
                columns: [
                    {
                        text: "",
                        width: "*"
                    },
                    {
                        text: totalPages > 1 ? `Лист ${page} из ${totalPages}` : `Лист ${page}`,
                        alignment: "center",
                        fontSize: 9,
                        width: 120
                    },
                    {
                        text: "",
                        width: "*"
                    }
                ]
            }),
        content: [
            ...header,
            ...intro,
            ...body,
            ...(payQr?.dataUrl ? [
                {
                    margin: [
                        0,
                        6,
                        0,
                        0
                    ],
                    columns: [
                        {
                            image: payQr.dataUrl,
                            width: 48
                        },
                        {
                            width: "*",
                            stack: [
                                {
                                    text: "Оплата по СБП",
                                    bold: true,
                                    fontSize: 10
                                },
                                {
                                    text: payQr.caption,
                                    fontSize: 9,
                                    margin: [
                                        0,
                                        2,
                                        0,
                                        0
                                    ]
                                },
                                {
                                    text: "Отсканируйте QR-код в приложении банка.",
                                    fontSize: 9,
                                    margin: [
                                        0,
                                        2,
                                        0,
                                        0
                                    ]
                                }
                            ]
                        }
                    ]
                }
            ] : [])
        ]
    };
}
/** PDF документа в Buffer. */ export async function renderPdf(
    kind: DocKind,
    number: string,
    payload: DocPayload,
    createdAt?: string
): Promise<Buffer> {
    const printer = new PdfPrinter({
        Tinos: fontFiles()
    });
    // QR оплаты печатается только если включён в настройках — акты и счета по ГОСТ
    // остаются чёрно-белыми, лишний блок в них не появляется по умолчанию.
    const pay = sbpPayment();
    // QR оплаты — только в платёжных документах (акт, счёт, договор, УПД).
    // Гарантийный талон и дефектная ведомость остаются без него.
    const payableDoc = kind === "act" || kind === "invoice" || kind === "contract" || kind === "upd";
    const due = Math.max(0, Number(payload.total) - Number(payload.paid));
    const qr = payableDoc && pay.inDocs ? await sbpQrDataUrl(240, due) : "";
    const payQr = qr
        ? {
            dataUrl: qr,
            caption: pay.caption
        }
        : null;
    const doc = printer.createPdfKitDocument(buildDocument(kind, number, payload, createdAt, payQr) as never);
    return new Promise((resolve, reject)=>{
        const chunks: Buffer[] = [];
        doc.on("data", (c)=>chunks.push(Buffer.from(c)));
        doc.on("end", ()=>resolve(Buffer.concat(chunks)));
        doc.on("error", reject);
        doc.end();
    });
}
