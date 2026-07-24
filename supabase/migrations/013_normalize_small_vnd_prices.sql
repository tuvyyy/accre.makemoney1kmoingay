update shop_products
set sell_price = sell_price * 1000
where sell_price > 0 and sell_price < 1000;

update orders
set
  sell_price = sell_price * 1000,
  cost_price = case
    when cost_price > 0 and cost_price < 1000 then cost_price * 1000
    else cost_price
  end
where sell_price > 0 and sell_price < 1000;

update provider_products
set cost_price = cost_price * 1000
where cost_price > 0 and cost_price < 1000
