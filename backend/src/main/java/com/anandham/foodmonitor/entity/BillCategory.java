package com.anandham.foodmonitor.entity;

public enum BillCategory {
    VEGETABLES("Vegetables"),
    FLOUR_GRAINS("Flour & Grains"),
    MASALA_SPICES("Masala & Spices"),
    GROCERIES("Groceries"),
    DAIRY_BEVERAGES("Dairy & Beverages"),
    GAS_UTILITIES("Gas & Utilities"),
    OTHER("Other");

    private final String label;

    BillCategory(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }
}
