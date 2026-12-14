/** @odoo-module **/
import { Component, onWillStart, useState } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";

class RestaurantDashboard extends Component {
    static template = "odoo_beyond_restaurant.Dashboard";
    setup() {
        this.orm = useService("orm");
        this.state = useState({ data: null, from: "", to: "", busy: false });
        onWillStart(() => this.refresh());
    }
    async refresh() {
        this.state.busy = true;
        try {
            const data = await this.orm.call("obr.restaurant.dashboard", "get_dashboard", [
                this.state.from || null, this.state.to || null,
            ]);
            this.state.data = data;
            this.state.from = data.date_from;
            this.state.to = data.date_to;
        } finally {
            this.state.busy = false;
        }
    }
    format(value) {
        return Number(value).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2});
    }
}
class IngredientStock extends Component {
    static template = "odoo_beyond_restaurant.IngredientStock";
    setup() {
        this.orm = useService("orm");
        this.action = useService("action");
        this.state = useState({ data: null, warehouse: "", query: "", busy: false });
        onWillStart(() => this.refresh());
    }
    async refresh() {
        this.state.busy = true;
        try {
            const data = await this.orm.call("obr.restaurant.dashboard", "get_ingredient_stock", [
                Number(this.state.warehouse) || null,
            ]);
            // A select model uses string values. Convert IDs in JavaScript,
            // not in the Owl template (where String is resolved on the context).
            this.state.data = {
                ...data,
                warehouses: data.warehouses.map(w => ({ ...w, value: String(w.id) })),
            };
            this.state.warehouse = String(data.warehouse_id || "");
        } finally {
            this.state.busy = false;
        }
    }
    get rows() {
        return (this.state.data?.rows || []).filter(r =>
            r.name.toLowerCase().includes(this.state.query.toLowerCase()));
    }
    number(value) {
        return value === null ? "—" : Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 });
    }
    openProduct(id) {
        return this.action.doAction({type: "ir.actions.act_window", res_model: "product.product",
            res_id: id, views: [[false, "form"]], target: "current"});
    }
}
registry.category("actions").add("obr_restaurant_dashboard", RestaurantDashboard);
registry.category("actions").add("obr_restaurant_stock", IngredientStock);
