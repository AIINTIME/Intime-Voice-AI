from app.services.livekit_inbound import inbound_number_forms


def test_indian_number_forms():
    assert inbound_number_forms("+918064269926") == ["+918064269926", "918064269926", "8064269926", "08064269926"]


def test_us_number_forms_and_no_plus_input():
    assert inbound_number_forms("14155550100") == ["+14155550100", "14155550100", "4155550100", "04155550100"]
