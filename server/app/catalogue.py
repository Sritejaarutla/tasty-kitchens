"""Every restaurant here is invented.

# name | area | cuisines | tagline | colour | minutes | cost for two | delivery fee
section > dish | price in rupees | v (veg) or n | drawing | description
"""
import re

TEXT = """
# Paradise Lane Biryani|Himayatnagar|Biryani, Hyderabadi|Slow-cooked dum biryani, sealed with dough|#f3c14b|32|550|29
Biryani > Chicken Dum Biryani|289|n|rice|Long-grain rice and marinated chicken, steamed in a sealed pot
Biryani > Mutton Dum Biryani|379|n|rice|Bone-in mutton, fried onions and saffron
Biryani > Paneer Biryani|259|v|rice|Charred paneer, mint and browned onions
Biryani > Egg Biryani|219|n|rice|Two masala eggs over dum rice
Starters > Chicken 65|229|n|kebab|Crisp chicken with curry leaves and green chilli
Starters > Mirchi Bajji|99|v|fritter|Stuffed chillies in gram flour batter
Sides > Mirchi ka Salan|89|v|curry|Peanut and sesame gravy
Sides > Onion Raita|49|v|bowl|Cool curd with onion and cumin
Desserts > Double ka Meetha|119|v|sweet|Fried bread soaked in saffron milk
Desserts > Qubani ka Meetha|139|v|sweet|Stewed apricots with cream
# Dosa District|Kukatpally|South Indian, Breakfast|Batter ground every morning|#8cc084|24|250|19
Dosa > Ghee Karam Dosa|119|v|dosa|Red chilli paste, podi and a lot of ghee
Dosa > Masala Dosa|99|v|dosa|Potato masala in a crisp dosa
Dosa > Pesarattu Upma|109|v|dosa|Green gram dosa filled with ginger upma
Dosa > Onion Rava Dosa|115|v|dosa|Lacy semolina dosa with onions
Tiffins > Ghee Podi Idli|89|v|idli|Button idlis tossed in gunpowder
Tiffins > Medu Vada|69|v|fritter|Two lentil vadas with sambar
Tiffins > Ven Pongal|95|v|bowl|Rice and moong dal with pepper and cashew
Drinks > Filter Coffee|39|v|drink|Strong decoction, frothy milk
Drinks > Buttermilk|35|v|drink|Curry leaf and ginger
# Tandoor Theory|Jubilee Hills|North Indian, Kebabs|Clay oven, coal and patience|#e8795a|38|800|39
Kebabs > Murgh Malai Tikka|319|n|kebab|Cream, cheese and white pepper
Kebabs > Tandoori Chicken, half|299|n|kebab|Kashmiri chilli and mustard oil
Kebabs > Paneer Tikka|279|v|kebab|Charred with peppers and onion
Curries > Butter Chicken|349|n|curry|Tomato, butter and fenugreek
Curries > Dal Makhani|249|v|curry|Black lentils simmered overnight
Curries > Palak Paneer|269|v|curry|Spinach, garlic and soft paneer
Breads > Garlic Naan|69|v|bread|Blistered, with butter
Breads > Laccha Paratha|65|v|bread|Flaky layered wheat bread
Drinks > Sweet Lassi|89|v|drink|Thick, with malai
# Wok & Whistle|Madhapur|Chinese, Asian|Loud woks, quick hands|#d9573c|28|500|29
Noodles > Chilli Garlic Noodles|199|v|noodles|Smoky, with spring onion
Noodles > Chicken Hakka Noodles|229|n|noodles|Cabbage, carrot and egg
Rice > Schezwan Fried Rice|209|v|rice|Red chilli and Sichuan pepper
Starters > Chilli Chicken|259|n|kebab|Wok-tossed with peppers
Starters > Veg Manchurian|199|v|curry|Vegetable dumplings in soy gravy
Starters > Chicken Momos|169|n|idli|Eight steamed, with hot chutney
Soups > Hot and Sour Soup|129|v|bowl|Mushroom, tofu and vinegar
Drinks > Iced Lemon Tea|89|v|drink|Brewed, not bottled
# Forno Nizam|Gachibowli|Pizza, Italian|48-hour dough, wood fire|#f08a4b|35|900|39
Pizza > Margherita|329|v|pizza|San Marzano tomato, mozzarella and basil
Pizza > Chicken Tikka Pizza|429|n|pizza|Tandoori chicken, red onion and mint
Pizza > Smoked Paneer|399|v|pizza|Paneer, jalapeno and roast capsicum
Pizza > Four Cheese|449|v|pizza|Mozzarella, cheddar, parmesan and blue
Pasta > Arrabbiata Penne|289|v|noodles|Garlic, chilli and tomato
Pasta > Chicken Alfredo|349|n|noodles|Cream, parmesan and black pepper
Sides > Garlic Bread|159|v|bread|With herb butter
Desserts > Tiramisu|229|v|sweet|Coffee, mascarpone and cocoa
# Patty Provisional|Kondapur|Burgers, Fast Food|Smashed thin, stacked high|#f6b042|26|450|25
Burgers > Double Smash Chicken|249|n|burger|Two patties, pickles and house sauce
Burgers > Crispy Paneer Burger|219|v|burger|Fried paneer slab and mint mayo
Burgers > Aloo Crunch|129|v|burger|Potato patty and tamarind ketchup
Burgers > Mutton Keema Burger|299|n|burger|Spiced mutton and onion jam
Sides > Masala Fries|119|v|fries|Tossed in chaat masala
Sides > Peri Peri Wings|229|n|kebab|Six wings, properly hot
Drinks > Cold Coffee|129|v|drink|With a scoop of ice cream
Drinks > Fresh Lime Soda|69|v|drink|Sweet, salted or both
# The Salad Ministry|Banjara Hills|Healthy, Salads|Bowls with an actual dressing policy|#a7c957|22|600|29
Bowls > Grilled Chicken Bowl|299|n|salad|Brown rice, avocado and lime
Bowls > Millet Buddha Bowl|269|v|salad|Foxtail millet, chickpeas and tahini
Bowls > Paneer Protein Bowl|279|v|salad|Grilled paneer, sprouts and greens
Salads > Watermelon Feta|229|v|salad|Mint and toasted pumpkin seeds
Salads > Caesar Salad|249|n|salad|Romaine, egg and anchovy dressing
Drinks > Green Juice|149|v|drink|Spinach, apple and ginger
Drinks > Tender Coconut Shake|159|v|drink|No added sugar
# Mithai Mandal|Secunderabad|Desserts, Sweets|Sweets for people who say just one|#f2a7b5|27|300|19
Sweets > Gulab Jamun, 4 pieces|119|v|sweet|Warm, in cardamom syrup
Sweets > Rasmalai, 2 pieces|139|v|sweet|Saffron milk and pistachio
Sweets > Kaju Katli, 250 g|299|v|sweet|Cashew and silver leaf
Sweets > Jalebi, 250 g|129|v|sweet|Fried to order
Chaat > Dahi Puri|99|v|fritter|Six, with sweet curd
Chaat > Samosa Chaat|89|v|fritter|Crushed samosa, chickpeas and chutney
Drinks > Badam Milk|89|v|drink|Hot or cold
# Coastal Tally|Ameerpet|Seafood, Andhra|The catch of the day, counted twice|#6bb5c9|40|750|35
Seafood > Royyala Vepudu|349|n|kebab|Prawns fried with curry leaf
Seafood > Chepala Pulusu|299|n|curry|Fish in tamarind gravy
Seafood > Tawa Pomfret|449|n|kebab|Whole fish, chilli and lime
Meals > Andhra Veg Meals|199|v|rice|Rice, pappu, pulusu, fry, curd and a sweet
Meals > Gongura Chicken Meal|279|n|rice|Sorrel leaf chicken with rice
Sides > Avakaya Rice|129|v|rice|Mango pickle, ghee and hot rice
Desserts > Bobbatlu|79|v|bread|Sweet lentil flatbread with ghee
# Midnight Maggi Co.|Miyapur|Fast Food, Breakfast|Hostel food with better plates|#ffd23f|18|200|15
Maggi > Cheese Maggi|89|v|noodles|Two kinds of cheese
Maggi > Egg Maggi|99|n|noodles|Scrambled in, with green chilli
Maggi > Tadka Maggi|85|v|noodles|Garlic, cumin and ghee
Toast > Bombay Sandwich|99|v|bread|Beetroot, potato and green chutney
Toast > Chilli Cheese Toast|95|v|bread|Four slices
Snacks > Masala Fries|89|v|fries|With lime
Drinks > Irani Chai|29|v|drink|With one Osmania biscuit
Drinks > Boost Milkshake|99|v|drink|Malty and cold
"""


def read(text: str) -> list[dict]:
    places: list[dict] = []
    for line in text.strip().splitlines():
        if line.startswith("# "):
            name, area, cuisines, tagline, color, minutes, two, fee = line[2:].split("|")
            n = len(places)
            ratings = 120 + (n * 83) % 400
            places.append({
                "slug": re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-"),
                "name": name, "area": area, "cuisines": cuisines.split(", "), "tagline": tagline, "color": color,
                "minutes": int(minutes), "costForTwo": int(two) * 100, "deliveryFee": int(fee) * 100,
                "ratingCount": ratings, "ratingSum": round(ratings * (3.9 + (n * 3) % 10 / 10)), "menu": [],
            })
        else:
            section, rest = line.split(" > ")
            name, price, veg, art, description = rest.split("|")
            places[-1]["menu"].append({
                "section": section, "name": name, "description": description, "art": art,
                "price": int(price) * 100, "veg": veg == "v", "available": True,  # paise, so totals are always exact
            })
    return places


CATALOGUE = read(TEXT)
